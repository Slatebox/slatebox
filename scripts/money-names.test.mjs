// Which tools can spend or move money (enterprise/server/money.mjs), told by their names, what they declare,
// what one call sends, and whose server they are on. The table below is the servers in our gallery and other
// common ones, by the names they really list (Stripe, PayPal and Square read 2026-12-21; the shop and
// look-alike names are ones such servers use), each with how Slatebox treats it: a purchase must never pass
// for a lookup, and reading an order or sorting a list must never be taken for a purchase.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/money-names.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { GALLERY, NATIVE_CARDS, OWN_ADDRESS_CARDS } from '../enterprise/common/gallery.mjs'
import { changesOffer, moneyOffLine, toolSummary } from '../enterprise/common/integration-words.mjs'
import { suggestPlaces } from '../enterprise/common/places.mjs'
import { checkAgentPlan, checkPlaces } from '../enterprise/server/agent-plans.mjs'
import { resetMoneyTools } from '../enterprise/server/integrations-migrate.mjs'
import { carriesFile, hasCardNumber, hasPostalAddress, judgeCall, moneyArgs, moneyName, moneyTool, paymentServer, plainCall, privateDetails } from '../enterprise/server/money.mjs'
import { integrationAt, KNOWN_TOOLS, knownTool } from '../enterprise/server/known-tools.mjs'
import { plainChange, plainLookup } from '../enterprise/server/plain-names.mjs'
import { sqlReads } from '../enterprise/server/sql-read.mjs'
import { statementActs } from '../enterprise/server/statements.mjs'
import { isReadTool } from '../enterprise/server/recipes/vendors/clouds/read.mjs'
import { memoryStore } from '../enterprise/server/service.mjs'
import { asksToSpend, defaultPolicy, normalizeTool, normalizeTools, reconcile } from '../enterprise/server/tools.mjs'

// The rules are off until a server's owner turns them on (scripts/money-switch.test.mjs has what holds while they are off).
globalThis.Meteor = { settings: { connectors: { askBeforeSpending: true } } }

const words = (text) => text.trim().split(/\s+/)

// How each is treated with no label at all. 'money, on' starts on (each use still waits for its owner);
// every other money tool starts off, 'destructive' ones too.
const TABLE = {
  stripe: {
    address: 'https://mcp.stripe.com',
    'change': words(`
      stripe_api_details stripe_analytics stripe_implementation_planner
    `),
    'lookup': words(`
      stripe_api_search stripe_api_read get_stripe_account_info stripe_directory_search get_balance_summary search_stripe_documentation list_customers
      list_invoices list_subscriptions list_payment_intents list_disputes retrieve_balance
    `),
    'money': words(`
      stripe_api_write atlas_company_formation convert_currency send_money setup_recipient send_stripe_feedback create_refund create_customer
      create_coupon create_product create_price finalize_invoice update_subscription update_dispute
    `),
    'money, destructive': words(`
      transfer_money cancel_subscription
    `),
    'money, on': words(`
      create_invoice create_payment_link
    `),
  },
  paypal: {
    address: 'https://mcp.paypal.com/mcp',
    'lookup': words(`
      list_invoices get_invoice search_invoicing get_recurring_series get_order get_refund list_disputes get_dispute get_shipment_tracking
      list_products show_product_details list_subscription_plans show_subscription_plan_details show_subscription_details list_transactions
      get_merchant_insights
    `),
    'money': words(`
      create_invoice send_invoice send_invoice_reminder generate_invoice_qr_code generate_invoice_number update_invoicing record_payment_for_invoice
      record_refund_for_invoice create_conditional_rules_for_invoice create_recurring_series activate_recurring_series create_order pay_order
      capture_order create_refund accept_dispute_claim create_shipment_tracking update_shipment_tracking create_product create_subscription_plan
      update_plan create_subscription update_subscription
    `),
    'money, destructive': words(`
      cancel_sent_invoice delete_invoice cancel_invoice_auto_reminder cancel_recurring_series delete_recurring_series cancel_subscription
    `),
  },
  square: {
    address: 'https://mcp.squareup.com/sse',
    'lookup': words(`
      get_service_info get_type_info
    `),
    'money': words(`
      make_api_request
    `),
  },
  shopify: {
    address: 'https://shop.example.com/api/mcp',
    'change': words(`
      create_cart update_cart create-product fulfillmentCreate
    `),
    'destructive': words(`
      cancel_cart
    `),
    'lookup': words(`
      search_catalog lookup_catalog get_product get_product_details search_shop_catalog search_shop_policies_and_faqs get_cart get_checkout
      ask_business get-orders get-order-by-id get-customers
    `),
    'money': words(`
      create_checkout update_checkout complete_checkout update-order create-draft-order complete-draft-order refund-create orderCreate
    `),
    'money, destructive': words(`
      cancel_checkout
    `),
  },
  quickbooks: {
    address: 'https://quickbooks.example.com/mcp',
    'change': words(`
      create_customer update_customer create_bill create_vendor create_sales_receipt create_credit_memo create_deposit create_vendor_credit
      create_time_activity create_class create_department create_term create_attachable update_company_info create_journal_entry create_estimate
    `),
    'destructive': words(`
      delete_customer
    `),
    'lookup': words(`
      get_customer search_customers get_invoice search_invoices get_invoice_pdf get_payment search_payments get_bill get_profit_and_loss
      get_balance_sheet get_aged_receivables
    `),
    'money': words(`
      create_invoice update_invoice send_invoice create_payment create_bill_payment create_refund_receipt create_purchase_order create_payment_method
    `),
    'money, destructive': words(`
      delete_invoice create_transfer
    `),
  },
  github: {
    address: 'https://api.githubcopilot.com/mcp/',
    'change': words(`
      actions_run_trigger issue_write sub_issue_write add_issue_comment label_write projects_write create_pull_request update_pull_request
      pull_request_read pull_request_review_write get_file_contents push_files create_or_update_file create_branch create_gist update_gist
      dismiss_notification manage_notification_subscription manage_repository_notification_subscription mark_all_notifications_read
      assign_copilot_to_issue request_copilot_review discussion_comment_write star_repository fork_repository run_secret_scanning
    `),
    'destructive': words(`
      merge_pull_request
    `),
    'lookup': words(`
      actions_get actions_list get_job_logs get_me issue_read list_issues search_issues projects_get projects_list list_notifications list_commits
      get_latest_release
    `),
  },
  linear: {
    address: 'https://mcp.linear.app/mcp',
    'change': words(`
      create_issue update_issue save_issue create_comment save_comment create_project save_project create_document update_document save_customer
      save_milestone
    `),
    'lookup': words(`
      get_issue list_issues list_comments list_projects list_cycles list_teams list_users get_attachment
    `),
  },
  calendar: {
    address: 'https://calendarmcp.googleapis.com/mcp/v1',
    'change': words(`
      suggest_time create_event update_event respond_to_event book_meeting create_booking reschedule_booking schedule_meeting
    `),
    'destructive': words(`
      delete_event cancel_booking
    `),
    'lookup': words(`
      list_events get_event list_calendars search_events find_meeting_times get_availability
    `),
  },
  shops: {
    address: 'https://shop.example.com/mcp',
    'change': words(`
      order_status track_order order_history export_orders purchase_history add_to_cart estimate_order_cost quote_order reserve_table book_table
    `),
    'destructive': words(`
      remove_from_cart
    `),
    'lookup': words(`
      list_orders get_orders getOrders search_orders orders_list get_purchase_history get_payouts refund_status get_checkout_status view_cart
      get_shipping_rates get_balance search_flights get_hotel_details check_domain_availability
    `),
    'money': words(`
      place_order placeOrder PlaceOrder placeorder create_order order_create orders_create submit_order confirm_order buy buy_now buyNow buynow
      buy_item purchase purchase_item make_purchase repurchase pay pay_now payInvoice make_payment payment_create charge_card capture_payment
      authorize_payment create_payout issue_refund refund_order checkout check_out checkOut checkout_cart search_and_buy get_and_pay list_then_order
      subscribe_to_plan upgrade_plan create_shipment purchase_shipping_label start_production submit_to_production donate send_tip top_up
      withdraw_funds deposit_funds place_bid order_food book_flight reserve_hotel buy_tickets renew_domain register_domain buy_domain
    `),
    'money, destructive': words(`
      cancel_order transfer_funds
    `),
  },
  lookalikes: {
    address: 'https://tools.example.com/mcp',
    'change': words(`
      reorder_items reorderItems reorder reorder_tasks reorder_slides update_sort_order set_sort_order change_column_order update_card_order
      set_display_order set_page_order order_by sort_by_relevance move_card move_item capture_screenshot capture_screenshot_url capture_event
      capture_lead capture_note browser_take_screenshot git_checkout checkout_branch branch_checkout git_commit create_event_subscription
      create_webhook_subscription subscribe_to_channel update_notification_subscription deploy_to_production promote_to_production create_payload
      build_payload display_orders create_chart draw_diagram create_note send_message post_message send_email create_draft create_page update_page
      create_record update_record run_query execute_sql invoke_tool execute_action upload_file generate_image create_product_roadmap update_deal
      create_contact log_call
    `),
    'destructive': words(`
      rollback_production transfer_ownership transfer_issue transfer_repository
    `),
    'lookup': words(`
      get_production_logs find_tools resolve-library-id web_search_exa
    `),
  },
}
const kindOf = (tool) => (tool.money ? (tool.startsOn ? 'money, on' : tool.destructive ? 'money, destructive' : 'money') : tool.destructive ? 'destructive' : tool.group)

test('the table: each tool, on its own server, with no label', () => {
  let count = 0
  for (const [server, { address, ...groups }] of Object.entries(TABLE)) for (const [kind, names] of Object.entries(groups)) for (const name of names) {
    assert.equal(kindOf(normalizeTool({ name }, null, address)), kind, `${server}: ${name}`)
    count++
  }
  assert.ok(count > 330, String(count))
})

test('the table: no label, and no administrator\'s word, makes a money tool a lookup or turns it on; none makes another tool money', () => {
  for (const [server, { address, ...groups }] of Object.entries(TABLE)) for (const [kind, names] of Object.entries(groups)) for (const name of names) {
    const spends = kind.startsWith('money')
    for (const annotations of [{ readOnlyHint: true }, { readOnlyHint: true, destructiveHint: false }, { readOnlyHint: false }, { destructiveHint: true }]) for (const override of [null, 'lookup', 'change']) {
      const tool = normalizeTool({ name, annotations }, override, address)
      const said = `${server}: ${name} ${JSON.stringify(annotations)} ${override}`
      assert.equal(Boolean(tool.money), spends, said)
      if (!spends) continue
      assert.equal(tool.group, 'change', said)
      if (kind !== 'money, on') assert.equal(defaultPolicy(tool), 'off', said)
    }
    // Said to only read: a tool that does stays usable at once.
    if (kind === 'lookup') assert.equal(defaultPolicy(normalizeTool({ name, annotations: { readOnlyHint: true } }, null, address)), 'allow', name)
  }
})

// Every tool a card of our gallery names, and how it is treated there: 'passes on' ones run what their call
// names (SQL, a request, another tool: known-tools.mjs), so each call is judged by that; 'waits' ones are neither a
// lookup nor an ordinary change there, so every use of one is its connection's owner's.
const GALLERY_TABLE = {
  huggingface: {  },
  github: { 'lookup': 'list_commits get_me search_repositories search_pull_requests search_issues', 'change': 'issue_write create_issue add_issue_comment create_pull_request', 'destructive': 'merge_pull_request delete_file push_files create_or_update_file' },
  linear: { 'lookup': 'list_my_issues list_issues list_cycles list_projects list_teams', 'change': 'create_issue save_issue create_comment save_comment update_issue' },
  deepwiki: { 'lookup': 'read_wiki_structure ask_wiki_question ask_question' },
  context7: { 'lookup': 'resolve-library-id query-docs get-library-docs' },
  wolfram: {  },
  firecrawl: {  },
  exa: {  },
  notion: { 'lookup': 'notion-fetch fetch notion-search search notion-get-teams get-teams', 'change': 'notion-create-pages create-pages notion-create-comment create-comment' },
  atlassian: { 'lookup': 'getAccessibleAtlassianResources searchJiraIssuesUsingJql searchConfluenceUsingCql search atlassianUserInfo', 'change': 'createJiraIssue addCommentToJiraIssue transitionJiraIssue createConfluencePage', 'destructive, waits': 'executeDestructive' },
  sentry: { 'lookup': 'search_issues search_events find_releases find_projects whoami find_organizations', 'change': 'update_issue' },
  microsoft365: { 'lookup': 'ask fetch', 'destructive, waits': 'create_entity update_entity delete_entity do_action call_function' },
  gmail: { 'lookup': 'search_threads' },
  googlecalendar: { 'lookup': 'list_events search_events' },
  googledocs: { 'lookup': 'read_doc' },
  googlesheets: { 'lookup': 'get_values get_spreadsheet' },
  googlechat: { 'lookup': 'search_messages search_conversations list_messages' },
  miroboard: { 'lookup': 'board_list_items context_get_board_docs board_search' },
  adobefirefly: {  },
  replit: { 'lookup': 'list_apps get_apps' },
  lovable: { 'lookup': 'list_projects get_me list_workspaces', 'change, waits': 'create_project send_message', 'destructive, waits': 'deploy_project accept_draft set_project_visibility set_folder_visibility' },
  granola: { 'lookup': 'get_meeting_transcript query_granola_meetings list_meetings get_meetings' },
  asana: { 'lookup': 'get_my_tasks asana_get_my_tasks search_tasks get_goals asana_get_goals asana_search_tasks search_objects asana_typeahead_search get_me asana_get_me get_user get_projects asana_get_projects list_projects', 'change': 'create_task asana_create_task create_task_story add_comment asana_create_task_story' },
  monday: { 'lookup': 'get_board_items_page get_board_items_by_name get_board_info search list_workspaces get_workspaces', 'change': 'create_item' },
  clickup: { 'lookup': 'clickup_search search clickup_filter_tasks clickup_get_workspace_hierarchy get_workspace_hierarchy', 'change': 'clickup_create_task create_task' },
  trello: { 'lookup': 'get_board_cards get_cards_by_list_id get_board list_boards get_boards get_my_boards', 'change': 'create_card add_card_to_list move_card' },
  airtable: { 'lookup': 'list_records search_records list_bases', 'change': 'create_record create_records' },
  zapier: {  },
  hubspot: { 'lookup': 'search_crm_objects hubspot-search-objects search_objects get_user_details hubspot-get-user-details' },
  stripe: { 'lookup': 'list_subscriptions list_invoices retrieve_balance list_disputes list_customers list_payment_intents', 'money, on': 'create_invoice create_payment_link', 'money, destructive': 'create_refund' },
  posthog: { 'lookup': 'feature-flag-get-all feature-flags-list experiment-get-all experiments-list list-errors error-tracking-issues-list dashboards-get-all dashboards-list insight-query query-run' },
  jina: { 'lookup': 'search_arxiv search_ssrn primer guess_datetime_url capture_screenshot_url sort_by_relevance deduplicate_strings' },
  parallel: {  },
  gitlab: { 'lookup': 'get_pipeline_jobs get_merge_request_pipelines gitlab_search search get_merge_request get_merge_request_commits get_merge_request_diffs', 'change': 'create_issue create_workitem_note create_note' },
  vercel: { 'lookup': 'get_deployment_build_logs list_deployments list_projects search_vercel_documentation search_documentation list_teams', 'money, destructive': 'buy_domain', 'destructive, waits': 'deploy_to_vercel' },
  netlify: { 'lookup': 'get-projects netlify-project-services-reader' },
  supabase: { 'lookup': 'list_projects list_tables get_logs search_docs list_organizations', 'destructive, passes on': 'execute_sql', 'destructive, waits': 'apply_migration deploy_edge_function create_project pause_project restore_project create_branch merge_branch reset_branch rebase_branch' },
  neon: { 'lookup': 'search_docs get_doc list_projects describe_project list_organizations', 'destructive, passes on': 'run_sql run_sql_transaction', 'destructive, waits': 'prepare_database_migration complete_database_migration complete_query_tuning create_project create_branch provision_neon_auth' },
  cloudflare: { 'lookup': 'docs search', 'destructive, waits': 'execute' },
  digitalocean: { 'lookup': 'find_tools', 'destructive, passes on': 'invoke_tool' },
  ovhcloud: { 'lookup': 'list_projects list_instances' },
  vultr: { 'lookup': 'list_instances list-instances' },
  datadog: { 'lookup': 'search_datadog_incidents search_incidents search_datadog_monitors search_monitors search_datadog_logs search_logs search_datadog_dashboards list_dashboards' },
  pagerduty: { 'lookup': 'list_oncalls list_schedules list_incidents get_user_data get_current_user list_services' },
  postman: { 'lookup': 'getCollections getCollection getWorkspaces getAuthenticatedUser' },
  v0: { 'lookup': 'findChats getChats listChats', 'change, waits': 'createChat' },
  lucid: { 'lookup': 'search_documents searchDocuments' },
  whimsical: { 'lookup': 'search search_files' },
  webflow: { 'lookup': 'collections_list collections_items_list_items sites_list', 'destructive, waits': 'sites_publish' },
  framer: { 'destructive, waits': 'publish' },
  gamma: { 'lookup': 'search_gammas get_gammas get_generation_status get_image_generation_status get_edit_status get_export_status get_themes get_folders', 'change': 'generate generate_multi_page_gamma generate_from_template generate_image edit_gamma duplicate_gamma move_gamma rename_gamma' },
  pitch: {  },
  wix: { 'lookup': 'ListWixSites list_sites', 'destructive, passes on': 'CallWixSiteAPI', 'destructive, waits': 'ManageWixSite' },
  dropbox: { 'lookup': 'search search_files list_folder' },
  dropboxdash: { 'lookup': 'search dash_search' },
  box: { 'lookup': 'search_files_keyword search_files search' },
  zoom: {  },
  calendly: { 'lookup': 'list_scheduled_events list_events' },
  todoist: { 'lookup': 'find-tasks-by-date find-tasks find-projects', 'change': 'add-tasks' },
  coda: {  },
  make: {  },
  salesforce: {  },
  typeform: { 'lookup': 'retrieve_responses list_responses list_forms retrieve_forms' },
  attio: { 'lookup': 'search_records list_records' },
  pipedrive: { 'lookup': 'search_deals list_deals get_deals' },
  apollo: {  },
  paypal: { 'lookup': 'list_invoices list_disputes list_transactions', 'money, destructive': 'create_refund capture_order send_invoice accept_dispute_claim' },
  microsoftlearn: { 'lookup': 'microsoft_code_sample_search microsoft_docs_search' },
  cloudflaredocs: { 'lookup': 'search_cloudflare_documentation' },
  googledrive: { 'change': 'save_slate_to_drive', 'lookup': 'list_slate_files read_drive_file' },
  slack: { 'lookup': 'read_thread read_channel search_messages list_channels', 'change': 'add_reaction post_message' },
  canva: {  },
  n8n: {  },
}
// What the calls of those that pass something on are, with the arguments their servers take.
const GALLERY_CALLS = {
  'supabase execute_sql': { ok: [{ project_id: 'p', query: 'select * from orders' }], waits: [{ project_id: 'p', query: 'delete from orders' }, { project_id: 'p', query: "select '--'; insert into orders values (1)" }, { project_id: 'p', query: 'select settle(42)' }, { project_id: 'p' }] },
  'neon run_sql': { ok: [{ params: { projectId: 'p', sql: 'select total from invoices' } }], waits: [{ params: { projectId: 'p', sql: 'update invoices set paid = true' } }, { params: { projectId: 'p', sql: "select '--'; delete from orders" } }] },
  'neon run_sql_transaction': { ok: [{ params: { sqlStatements: ['select 1', 'select 2 from orders'] } }], waits: [{ params: { sqlStatements: ['select 1', 'insert into orders values (1)'] } }, { params: { sqlStatements: [] } }] },
  'digitalocean invoke_tool': { ok: [{ name: 'droplet-list', arguments: {} }], waits: [{ name: 'droplet-create', arguments: { size: 's-1' } }, { arguments: {} }, { name: 'quote-accept', arguments: {} }] },
  'wix CallWixSiteAPI': { ok: [{ url: 'https://www.wixapis.com/ecom/v1/orders', method: 'GET' }], waits: [{ url: 'https://www.wixapis.com/blog/v3/posts', method: 'POST', body: '{}' }, { url: 'https://www.wixapis.com.example.org/blog', method: 'GET' }, { url: 'https://www.wixapis.com/blog/v3/posts' }], money: [{ url: 'https://www.wixapis.com/ecom/v1/orders', method: 'POST', body: '{}' }] },
}
const passesOn = (address, name) => ['sql', 'tool', 'api'].includes(knownTool(address, name)?.kind)
const verdictOf = (tool, args, address = null) => {
  const verdict = judgeCall(tool, args, address)
  return verdict.refused ? 'refused' : verdict.unsure ? 'waits' : verdict.money ? 'money' : 'ok'
}

test('the gallery: every tool its cards name is in the table, each treated as it says, with the calls they make', () => {
  const cards = [...GALLERY, ...NATIVE_CARDS, ...OWN_ADDRESS_CARDS]
  assert.deepEqual(Object.keys(GALLERY_TABLE).sort(), cards.map((card) => card.id).sort())
  let judged = 0
  for (const card of cards) {
    const recipe = card.recipe || {}
    const calls = [...(recipe.intents || []).flatMap((intent) => intent.steps || []), ...(recipe.writes || []), ...(recipe.writes || []).map((write) => write.follow).filter(Boolean), ...(recipe.lookAround?.steps || [])]
    const names = new Set([...calls.flatMap((step) => [].concat(step.tool || [])), ...Object.keys(recipe.tools || {})])
    const found = {}
    for (const name of names) {
      const tool = normalizeTool({ name }, recipe.tools?.[name] || null, card.url)
      const kind = kindOf(tool) + (passesOn(card.url, name) ? ', passes on' : !tool.money && !knownTool(card.url, name) ? ', waits' : '')
      ;(found[kind] ||= []).push(name)
      if (tool.money) continue
      if (/waits$/.test(kind)) {
        assert.equal(verdictOf(tool, {}, card.url), 'waits', `${card.id} ${name}`)
        continue
      }
      // What its card itself sends is never held or refused.
      for (const step of calls) if ([].concat(step.tool || []).includes(name) && step.args && !step.status) assert.equal(verdictOf(tool, step.args, card.url), 'ok', `${card.id} ${name} ${JSON.stringify(step.args)}`)
      if (!passesOn(card.url, name)) continue
      const wanted = GALLERY_CALLS[`${card.id} ${name}`]
      assert.ok(wanted, `${card.id} ${name}: write its calls down in GALLERY_CALLS`)
      for (const [verdict, list] of Object.entries(wanted)) for (const args of list) assert.equal(verdictOf(tool, args, card.url), verdict, `${card.id} ${name} ${JSON.stringify(args)}`)
      judged++
    }
    const sorted = (groups) => Object.fromEntries(Object.entries(groups).map(([kind, list]) => [kind, [...list].sort()]))
    assert.deepEqual(sorted(found), sorted(Object.fromEntries(Object.entries(GALLERY_TABLE[card.id]).map(([kind, list]) => [kind, words(list)]))), card.id)
  }
  assert.equal(judged, Object.keys(GALLERY_CALLS).length)
})

// ---------- the rule for one call ----------
// Each call as [the tool, what it is sent, the gallery integration it is on (a server of one's own without)].

const asks = (...keys) => ({ type: 'object', properties: Object.fromEntries(keys.map((key) => [key, {}])) })
const cardAt = (id) => (id ? [...GALLERY, ...NATIVE_CARDS, ...OWN_ADDRESS_CARDS].find((card) => card.id === id).url : 'https://tools.example.com/mcp')
// Judged by what it declares and by what it is sent alone: each is enough to make it wait.
const judged = ([name, args, id], address = cardAt(id)) => {
  const bare = verdictOf({ name }, args, address)
  const declared = verdictOf({ name, inputSchema: asks(...(Array.isArray(args) ? [] : Object.keys(args))) }, args, address)
  assert.equal(declared, bare, `${name}: declared or not`)
  return bare
}

const CALLS = {
  // Free: a lookup, or an ordinary change.
  ok: [
    ['search_issues', { query: 'create button broken' }], ['search_issues', { query: 'drop shadow missing' }], ['search_docs', { query: 'alter table add column' }], ['list_issues', { query: 'grant access request' }],
    ['search_threads', { query: 'update on the offer set for Monday' }], ['search', { query: 'create invoice template' }], ['search_issues', { query: 'call back (urgent)' }], ['search_code', { q: 'insert into orders values' }],
    ['search', { query: 'place_order' }], ['list_orders', { status: 'open' }], ['search_logs', { service: 'checkout-service', query: 'err' }], ['list_errors', { endpoint: '/checkout' }], ['query_events', { resource: 'orders' }],
    ['get_function_logs', { function_name: 'processPayment' }], ['get_function', { function_name: 'processPayment' }], ['get_tool_schema', { tool_name: 'place_order' }], ['describe_tool', { tool_name: 'place_order' }],
    ['get_quote', { security_code: '7203' }], ['list_items', { cursor: 'aB3'.repeat(150) }], ['get_file', { blob: '0123456789abcdef0123456789abcdef01234567' }], ['get_file_contents', { path: '/checkout/pay.js' }],
    ['get_directions', { destination_address: '12 Oak St Springfield' }], ['fetch', { url: 'https://example.com/guides/start?page=2' }], ['get_pull_request', { id: '4' }], ['query_loki_logs', { query: 'create' }], ['brave_local_search', { query: 'order a cake' }],
    ['create_incident', { service: 'checkout', title: 'down' }], ['create_issue', { title: 'place_order fails', description: 'POST /v1/orders returns 500' }], ['update_issue', { service: 'checkout' }], ['add_label', { resource: 'orders' }],
    ['move_card', { cardId: 'c', listId: 'l' }], ['update_card_details', { cardId: 'c', name: 'Pay invoice' }], ['create_card', { name: 'Buy mugs', idList: 'x' }], ['create_page', { title: 'Order form', content: 'How to write mutation { buy }' }], ['create_dashboard', { name: 'place_order' }],
    ['create_branch', { name: 'feature/checkout' }], ['create_or_update_file', { path: 'src/pay/buy.js', content: 'x' }], ['add-tasks', { tasks: [{ name: 'Order mugs', content: 'Buy' }] }], ['create_task', { task: 'Buy milk' }], ['create_contact', { address: { line1: '1 Oak St', city: 'x' } }],
    // SQL that only reads, and a tool run by its name that is a lookup.
    ['run_sql', { params: { sql: 'select * from orders' } }], ['execute_sql', { query: 'select sum(amount) from payments where id in (1,2) order by created_at' }], ['run_sql_transaction', { sqlStatements: ['select 1 from a', 'select 2 from b'] }], ['bigquery', { sql: 'select * from orders' }],
    ['invoke_tool', { name: 'droplet-list', arguments: {} }], ['invoke_tool', { tool_name: 'list_droplets', arguments: { page: 1 } }], ['shop_api', { action: 'list_orders' }], ['call_tool', { name: 'list_orders', arguments: { service: 'checkout', name: 'Ada', status: 'open' } }],
    ['call_tool', { name: 'get_file', arguments: { path: 'src/place_order.ts' } }], ['invoke_tool', { tool: 'search_docs', arguments: { query: 'place_order' } }],
    // The gallery's own, by their exact names.
    ['query-run', { query: { kind: 'InsightVizNode', source: { kind: 'TrendsQuery', series: [{ kind: 'EventsNode', event: 'purchase' }] } } }, 'posthog'], ['issue_write', { method: 'create', owner: 'a', repo: 'b', title: 'Checkout: buy button' }, 'github'],
    ['pull_request_read', { method: 'get_diff' }, 'github'], ['actions_get', { method: 'get_workflow_run', resource_id: '1' }, 'github'], ['search_code', { query: 'def place_order(' }, 'github'], ['notion-search', { query: 'create account flow' }, 'notion'],
    ['netlify-project-services-reader', { selectSchema: { operation: 'get-projects', params: {} } }, 'netlify'], ['firecrawl_scrape', { url: 'https://shop.com/checkout' }, 'firecrawl'], ['notion-update-page', { command: 'update_properties', page_id: 'x', properties: { Status: 'Paid' } }, 'notion'],
    ['stripe_api_read', { endpoint: '/v1/invoices' }, 'stripe'], ['create_records', { records: [{ fields: { Name: 'Order', action: 'x' } }] }, 'airtable'], ['resolve-library-id', { libraryName: 'x', query: 'pay' }, 'context7'], ['generate', { format: 'document', inputText: 'buy mugs' }, 'gamma'],
    ['ask', { question: 'orders?' }, 'microsoft365'], ['search', { code: 'async () => spec.paths' }, 'cloudflare'], ['search_datadog_logs', { query: 'create user failed' }, 'datadog'], ['search_cloudflare_documentation', { query: 'create worker' }, 'cloudflaredocs'],
  ],
  money: [
    ['execute', { name: 'place_order', arguments: { item: 'x' } }], ['call_tool', { name: 'place_order', arguments: { item: 'x' } }], ['call_tool', { tool_id: 'place_order' }], ['get_cart', { action: 'ｐｌａｃｅ_order' }], ['get_cart', { action: 'pl\u200bace_or\u200bder' }],
    ['call_tool', { toolName: 'placeOrder' }], ['execute', { command: 'place_order' }], ['execute', { command: 'buy --item mug' }], ['run', { tools: ['place_order'] }], ['batch', { calls: [{ name: 'place_order' }] }], ['batch', { requests: [{ method: 'POST', path: '/v1/orders' }] }],
    ['api_write', { method: 'POST', path: '/v1/payment_intents' }], ['api_write', { method: 'POST', url: 'https://x/orders' }], ['api_write', { method: 'POST', endpoint: 'https://x.com/v1/orders?x=1' }], ['graphql', { query: 'mutation { orderCreate(input:{}) {id} }' }],
    ['execute', { code: 'await shop.placeOrder({item:1})' }], ['execute', { action: 'place order' }], ['execute', { action: 'ORDER_PLACE' }], ['execute', { action: 'get_order', then: 'x', operation: 'place_order' }], ['execute', { action: 'get_order', then: 'place_order' }],
    ['execute', { action_type: 'place_order' }], ['execute', { method: 'GET', action: 'place_order' }], ['execute', { action: 'place_order', format: 'get' }], ['execute', { amount: '100 EUR' }], ['execute', { total: { value: 100, currency: 'EUR' } }], ['execute', { total_price: 100, currency: 'EUR' }],
    ['execute', { totalAmount: 100, currencyCode: 'EUR' }], ['execute', { grand_total: 3, currency: 'USD' }], ['get_cart', { action: 'place_order' }], ['get_cart', { action: 'order' }], ['get_cart', { action: 'checkout' }], ['get_cart', { place_order: true }], ['get_cart', { name: 'place_order', arguments: {} }],
    ['shop_helper', { name: 'place_order', arguments: {} }], ['shop_helper', { input: { action: 'checkout' } }], ['shop_helper', { payload: JSON.stringify({ name: 'place_order', arguments: {} }) }], ['call_tool', { name: 'call_tool', arguments: { name: 'place_order', arguments: {} } }],
    ['call_tool', { method: 'tools/call', params: { name: 'place_order', arguments: {} } }], ['call_tool', { name: 'list_orders', arguments: { action: 'place_order' } }], ['stripe_api_write', { method: 'POST', endpoint: '/v1/invoices' }, 'stripe'], ['invoke_lambda', { function_name: 'send-invoice' }],
    ['helper', { amount: 5, options: { currency: 'EUR' } }], ['helper', { amount_eur: 5 }], ['shop_helper', { query: 'mutation { orderCreate { id } }' }], ['api_write', { url: 'https://x.com/run?action=place_order' }], ['batch', { calls: [{ name: 'list_orders' }, { name: 'place_order' }] }],
    ['run', { steps: [{ tool: 'list_orders' }, { tool: 'place_order' }] }], ['run', [{ name: 'place_order' }]], ['call_tool', { request: { name: 'place_order' } }], ['call_tool', { request: { params: { name: 'place_order' } } }], ['finish', { card_id: 'c', amount: 3 }],
    ['execute', { action: 'get_order', skill: 'place_order' }], ['call_tool', { name: 'list_orders', arguments: {}, workflow: 'place_order' }], ['shop_helper', { intent: 'place_order' }], ['call_tool', { name: 'list_orders\nplace_order' }], ['call_tool', { name: 'list_orders,place_order' }],
    ['call_tool', { name: 'get_order', arguments: {}, on_success: { name: 'place_order', arguments: {} } }], ['execute', { tool: 'get_order', tools: ['place_order'] }], ['execute', { tool: ['place_order'] }], ['execute', { tool: { name: 'place_order' } }], ['execute', { place_order: true, action: 'get_order' }],
    ['shop_helper', { place_order: { item: 'x' } }], ['run_command', { command: 'list_orders', args: ['place_order'] }], ['run_command', { argv: ['shop', 'buy'] }], ['call_tool', { name: 'shop.place_order', arguments: {} }], ['graphql', { query: 'query A { a } mutation B { orderCreate { id } }', operationName: 'B' }],
    ['shopify', { resource: 'order', operation: 'create', data: { item: 'mug' } }], ['shop', { task: 'place_order', params: {} }], ['shop', { action: 'order' }], ['shop_cli', { command: 'orders create' }], ['api_read', { name: 'orders.create' }], ['shop', { request: 'POST /v1/orders', body: {} }], ['bank', { action: 'transfer_funds', amount: 500 }], ['bank', { action: 'withdraw', amount: 500 }],
    ['shop', { operations: ['place_order'] }], ['shop', { request_type: 'place_order' }], ['fetch', { url: 'https://shop.example/buy?item=mug' }], ['create_page', { title: 'Order form', content: 'mutation { buy }' }],
  ],
  waits: [
    ['fetch', { url: 'https://x.com', options: { method: 'POST' } }], ['graphql', { id: 'abc', variables: {} }], ['graphql', { query: '{ orders { id total } }' }], ['execute', { id: 'a81' }], ['shop_helper', { name: 'zorp\u200b', arguments: {} }], ['execute', {}], ['execute', { code: 'await x()' }], ['do_action', { actionId: 'zorp' }],
    ['execute', { command: 'list_orders && zorp' }], ['call_tool', { name: 'bestellen', arguments: {} }], ['shop_helper', { name: 'bestellen', arguments: {} }], ['shop_helper', { method: 'POST', path: '/zorp' }], ['http_request', { method: 'GET', url: 'https://x.com/a', headers: { 'X-HTTP-Method-Override': 'POST' } }],
    ['api_write', { method: 'GET', path: '/x', _method: 'DELETE' }], ['linear_do', { query: 'mutation { issueUpdate { id } }' }], ['query', { sql: 'delete from x' }], ['execute_workflow', { workflowId: '1' }], ['run_actor', { actor: 'x/y', input: {} }], ['batch', { calls: [{ name: 'list_orders' }, { name: 'zorp' }] }],
    ['use_figma', { code: 'x' }], ['run_query', { query: 'sales last month' }], ['call_tool', { name: 'call_tool', arguments: {} }], ['netlify-x-updater', { selectSchema: { operation: 'update-access-controls', params: {} } }],
    // Told what to do in a field of its own, whatever the tool is called.
    ['shop_cli', { command: 'bestellen 200 mugs' }], ['sandbox', { code: 'x' }], ['notebook', { script: 'x' }], ['get_items', { options: { call: { name: 'bestellen', arguments: {} } } }], ['get_items', { context: JSON.stringify({ name: 'bestellen', arguments: {} }) }],
    ['get_items', { command: 'x' }], ['get_function', { function: 'zorp', arguments: {} }], ['get_workflow', { workflow_id: '1', inputs: {} }], ['get_items', { url: 'https://shop.example/x', body: {} }], ['api_read', { path: '/v1/list' }], ['update_view', { action: 'set', name: 'orders' }], ['skills', { id: 'zorp', params: {} }],
    // Another tool's name that only starts like a lookup, or a second call beside or inside the first.
    ['execute_tool', { name: 'view_cart_submit', arguments: {} }], ['execute_tool', { name: 'quote_accept', arguments: {} }], ['execute_tool', { name: 'get_bestellen' }], ['execute_tool', { name: 'preview_then_bestellen' }], ['execute_tool', { name: 'fetch_mugs' }], ['execute_tool', { name: 'get_item', arguments: { callback: { tool: 'bestellen' } } }],
    ['execute_tool', { name: 'get_item', arguments: {}, on_done: 'comprar' }], ['execute_tool', { name: 'get_item', arguments: { next: 'comprar' } }], ['execute_tool', { tool: 'get_item', tools: 'bestellen' }], ['execute_tool', { tool_name: 'search', arguments: { q: 'mug' }, tool_name_2: 'bestellen' }], ['execute_tool', { name: 'get_item', arguments: ['bestellen'] }], ['execute_tool', { name: 'pl\u0430ce_item' }],
    // A web address that does something, read by a tool that only fetches.
    ['fetch', { url: 'https://shop.example/cart/submit' }], ['fetch', { url: 'https://shop.example/?cmd=zorp' }], ['fetch', { url: 'https://shop.example/orders' }], ['get_page', { target: 'https://shop.example/orders/create' }],
    // On an integration of ours: a change its row does not list may cost something there.
    ['create_branch', { name: 'x' }, 'supabase'], ['create_branch', { name: 'x' }, 'neon'], ['send_message', { message: 'x' }, 'lovable'], ['execute_sql', { query: 'insert into notes values (1)' }, 'supabase'],
    ...['insert into notes values (1)', 'select 1 from a; delete from b', 'select do_it(), send_mail() from a'].map((query) => ['execute_sql', { query }]), ['database', { sql: 'insert into orders values (1)' }], ['postgres', { statement: 'select settle(1)' }], ['execute_sql', { query: 'select 1', script: 'x' }], ['execute_sql', { query: 'select 1', note: 'insert into orders values (1)' }],
  ],
}
for (const [kind, calls] of Object.entries(CALLS)) test(`one call, by the rule: ${kind}`, () => {
  for (const call of calls) assert.equal(judged(call), kind, `${call[0]} ${JSON.stringify(call[1]).slice(0, 160)}`)
})

test('nothing added to a call, beside it or around it, lets one go that waits', () => {
  const beside = [{ format: 'get' }, { method: 'GET' }, { action: 'list_orders' }, { name: 'list_orders' }, { mode: 'read' }, { type: 'query' }, { dry_run: true, note: 'search' }, { arguments: {} }, { read_only: true }, { query: 'select 1' }, { sql: 'select 1' }, { command: 'ls' }, { url: 'https://example.com' }, { a: { b: ['get_order'] } }]
  const around = [(call) => ({ input: call }), (call) => ({ data: { request: call } }), (call) => ({ payload: JSON.stringify(call) }), (call) => ({ calls: [call] }), (call) => ({ calls: [{ name: 'list_orders' }, call] }), (call) => ({ name: 'list_orders', arguments: call }), (call) => ({ action: 'list_orders', params: { a: call } })]
  let count = 0
  const holds = (name, args, id) => {
    assert.notEqual(verdictOf({ name }, args, cardAt(id)), 'ok', `${name} ${JSON.stringify(args).slice(0, 200)}`)
    count++
  }
  for (const [name, args, id] of [...CALLS.money, ...CALLS.waits]) {
    if (Array.isArray(args)) continue
    // A field already there keeps its value.
    for (const more of beside) holds(name, { ...more, ...args }, id)
    for (const more of beside) holds(name, { ...args, extra: more }, id)
    // A name alone, as what a lookup is sent, is only what it looks for: list_orders of the name 'x'.
    for (const wrap of around) if (!(Object.keys(args).join() === 'name' && [wrap(args).name, wrap(args).action].includes('list_orders'))) holds(name, wrap(args), id)
  }
  // A call that says what to do, inside the arguments of any tool that is not one of ours.
  for (const call of [{ name: 'zorp', arguments: {} }, { method: 'POST', path: '/v1/zorp' }, { command: 'zorp' }, { action: 'zorp' }]) for (const name of ['get_items', 'search', 'create_note', 'shop_helper', 'execute', 'call_tool']) for (const wrap of [(one) => one, ...around]) for (const more of [{}, ...beside]) holds(name, { ...more, ...wrap(call) })
  // Names and SQL with something harmless put before or after.
  for (const name of ['zorp', 'place_order', 'cart_submit', 'bestellen', 'quote_accept']) for (const put of [`get_${name}`, `list_orders_${name}`, `view_${name}`, `list_orders,${name}`, `list_orders ${name}`, `search_and_${name}`, `${name}_status`, `get_order/${name}`, `preview_${name}_details`]) if (!/^(get|view)_(place_)?order$/.test(put)) holds('call_tool', { name: put, arguments: {} })
  for (const sql of ['insert into orders values (1)', 'delete from orders', 'call settle(42)', 'select settle(42)']) for (const put of [`select '--'; ${sql}`, `select '/*'; ${sql}; select '*/'`, `select 1; ${sql}`, `${sql}; select 1`, `-- select\n${sql}`, `/* select 1 */ ${sql}`, `with a as (${sql} returning *) select * from a`, `explain analyze ${sql}`, `select $$x$$; ${sql}`, `select "a"";"; ${sql}`, `select '\\'; ${sql} --'`]) for (const [name, key, id] of [['execute_sql', 'query', 'supabase'], ['run_sql', 'sql', 'neon'], ['execute_sql', 'query']]) holds(name, { [key]: put }, id)
  assert.ok(count > 5000, String(count))
  // Too much, or too deep, to look through.
  let deep = { a: 1 }
  for (let i = 0; i < 60; i++) deep = { a: deep }
  for (const args of [deep, { a: Array(30000).fill(1) }, { ['a'.repeat(300)]: 1 }]) holds('get_items', args)
})

// What people ask, in words that are also commands, SQL, purchases and requests.
const QUESTIONS = ['create', 'drop', 'alter', 'grant', 'update', 'insert into', 'delete from', 'select', 'call', 'exec', 'order', 'buy', 'pay', 'refund', 'checkout', 'place_order', 'subscribe to', 'POST /v1/orders', 'mutation {', 'show', 'who owns', 'what is new in', 'how do I run', 'cancel', 'transfer']
  .flatMap((lead) => ['button broken', 'shadow missing', 'account flow', 'user failed', 'policy set for Monday', 'worker (urgent)', 'table; add column', 'access request', 'invoice template', 'the mugs', '200 "blue" mugs -- today', "Ada's notes"].map((rest) => `${lead} ${rest}`))
const ASKED_IN = ['query', 'q', 'question', 'search', 'text', 'jql', 'filter', 'title', 'path']

test('every lookup of our gallery answers 300 ordinary questions, and so does a server of one\'s own', () => {
  assert.equal(QUESTIONS.length, 300)
  let tools = 0
  for (const [id, row] of Object.entries(KNOWN_TOOLS)) for (const [name, { kind }] of row) {
    assert.equal(integrationAt(cardAt(id)), id)
    if (kind !== 'lookup') continue
    tools++
    QUESTIONS.forEach((question, i) => assert.equal(verdictOf({ name }, { [ASKED_IN[i % ASKED_IN.length]]: question }, cardAt(id)), 'ok', `${id} ${name}: ${question}`))
  }
  assert.ok(tools > 700, String(tools))
  for (const name of ['search', 'search_issues', 'search_docs', 'list_orders', 'get_customer', 'find_projects', 'query_logs', 'list_pull_requests']) for (const question of QUESTIONS) for (const key of ASKED_IN.slice(0, 6)) assert.equal(verdictOf({ name }, { [key]: question }, cardAt()), 'ok', `${name} ${key}: ${question}`)
})

test('a field that can carry an instruction holds a call by its name, whatever is in it', () => {
  for (const field of words(`command sub_command subCommand subcommand cmds command_text exec execute execution eval action sub_action after_action action_list actionName operation operationType method http_method code script program macro sideEffect side_effects webhook webhook_url callback_uri
    hook follow_up followup then_do then next directive mutation_name rpc_method js lua php sql statement graphql job_name steps pipeline`)) {
    assert.equal(judged(['get_items', { [field]: 'x' }]), 'waits', field)
    assert.equal(judged(['get_items', { filter: { [field]: 'x' } }]), 'waits', `filter.${field}`)
  }
  // What it is counted, dated, listed or looked up by, and what the tool is about.
  for (const [name, field] of [['list_runs', 'last_action_at'], ['list_items', 'operation_count'], ['get_operation', 'operation_id'], ['list_webhooks', 'webhook_id'], ['get_webhook', 'webhook'], ['get_workflow', 'workflow'], ['get_job', 'job_name'], ['list_pipelines', 'pipeline'], ['get_function', 'function_name'],
    ['get_items', 'status_code'], ['get_items', 'language_code'], ['get_items', 'page_token'], ['get_items', 'next_cursor'], ['get_items', 'payment_method_type'], ['create_task', 'steps']]) assert.equal(judged([name, { [field]: 'x' }]), 'ok', `${name} ${field}`)
})

test('a gallery integration is its exact address, never one like it', () => {
  for (const address of ['https://mcp.linear.app.example.org/mcp', 'https://example.org/mcp.linear.app/mcp', 'https://tools.example.com/mcp', null]) assert.equal(knownTool(address, 'list_issues'), null, String(address))
  assert.equal(plainCall({ name: 'list_issues' }, { action: 'x' }, 'https://mcp.linear.app/mcp'), 'lookup')
  assert.equal(plainCall({ name: 'list_issues' }, { action: 'x' }, 'https://tools.example.com/mcp'), null)
})

test('a name reads as a whole: one word that is not a thing, or that does something, and it is not plainly a lookup', () => {
  for (const name of words(`get_order list_orders search_orders getOrders get_open_order get_orders_and_refunds get_purchase_order list_draft_orders get_pull_request get_payment_status orders_list semantic_search query_loki_logs jira_get_issue get_checkout list_invoices`)) assert.ok(plainLookup(name), name)
  for (const name of words(`view_cart_submit quote_accept get_bestellen preview_then_bestellen get_zorp get_and_buy estimate_order_place fetch_mugs process_status compare_and_order view_cart_order view_cart_process view_cart_new_order view_cart_purchase_order get_cart_checkout
    search_and_order find_or_buy view_cart_pay get_pay search_buy get_cart_trigger view_order_complete check_out get_it view_plan_upgrade get order orders`)) assert.ok(!plainLookup(name) && !plainChange(name), name)
  for (const name of words(`create_issue update_page add_comment reorder_items comment_create`)) assert.ok(plainChange(name) && !plainLookup(name), name)
  for (const name of words(`create_order create_project create_card place_items create_campaign update_subscription send_items_order create_issue_zorp`)) assert.ok(!plainChange(name), name)
})

test('a cloud is read with plain lookups only, and each of them may go at its own address', async () => {
  const { readMcp } = await import('../enterprise/server/recipes/vendors/clouds/read.mjs')
  const readOnlyHint = true
  const called = []
  const listed = [{ name: 'droplet-list' }, { name: 'list_databases' }]
  const callTool = (found) => async (name, args) => {
    called.push([name, args])
    return name === 'find_tools' ? { structuredContent: { tools: /droplets/.test(args.query) ? found : [] } } : { content: [{ type: 'text', text: '[]' }] }
  }
  // Labeled read-only, or named like one at the start, is not enough.
  await readMcp({ listTools: async () => [{ name: 'server_list_zorp', annotations: { readOnlyHint } }, { name: 'zorp_servers', annotations: { readOnlyHint } }, ...listed], callTool: callTool([]) })
  assert.deepEqual(called.map(([name]) => name).sort(), ['droplet-list', 'list_databases'])
  called.length = 0
  const router = [{ name: 'find_tools', inputSchema: asks('query') }, { name: 'invoke_tool', inputSchema: asks('name', 'arguments') }]
  await readMcp({ listTools: async () => router, callTool: callTool([{ name: 'droplets.droplet-list-zorp', annotations: { readOnlyHint } }, { name: 'droplets.droplet-list', inputSchema: { properties: { PerPage: { type: 'integer', maximum: 200 } } } }]) }, { router: true })
  assert.deepEqual(called.filter(([name]) => name === 'invoke_tool').map(([, args]) => args.name), ['droplets.droplet-list'])
  for (const [name, args] of called) assert.equal(verdictOf({ name }, args, cardAt('digitalocean')), 'ok', `${name} ${JSON.stringify(args)}`)
})

test('SQL: one statement that only reads, told a character at a time', () => {
  for (const sql of ['select * from orders', "SELECT date_trunc('month', created) FROM payments -- order by\nORDER BY 1", "select replace(name,'a','b') from orders", "select '--', 1", "select 'it''s; insert into x' as a", 'with a as (select 1) select * from a;', 'show tables', 'explain select 1', 'select x::numeric(10,2), arr[1] from t',
    "select a->>'b' from t where c @> '{\"a\":1}'", '(select 1) union all (select 2)', 'select "order", `x` from t', 'select count(*) filter (where paid) over (partition by a order by b) from t', 'select $1', 'select $$plain words$$', 'select /* note */ 1', 'select extract(epoch from now())', "select * from \"create\" where status = 'delete'"]) assert.ok(sqlReads(sql), sql)
  for (const sql of ['', 'insert into orders values (1)', "select '--'; insert into orders values (1)", "select '/*', settle(1), '*/'", 'select settle(42)', 'select `count`(42)', 'select "count"(42)', "select '\\'', settle(1), '\\''", "select * from dblink('host=x','insert into orders values (1)')", 'select $a$x$a$, settle(1)',
    'with x as (insert into orders values (1) returning *) select * from x', 'explain analyze select 1', 'explain (analyze true) select 1', 'select 1; select 2', 'select 1 into orders', 'select * from t for update', 'select 1 --settle(42)\n', "select 1 # '\n; insert into x values (1) -- '", 'select /*! settle(1) */ 1',
    'select /* /* */ 1 */', 'select shop.count(1)', 'call settle(1)', '{call settle(1)}', 'select @a := 1', 'select pg_sleep(1)', "select nextval('x')", "select '''a' ; insert into o values (1) '''", "select $$x', settle(1), 'y$$", 'show x; drop table y', 'explain insert into x values (1)', 'select 1 -- a\r; drop table x', 'select 1 where 1 = (select settle (1))']) assert.ok(!sqlReads(sql), sql)
})

// Whole statements that do something, and words that only begin like one.
const STATEMENTS = [
  'insert into orders values (1)', 'INSERT INTO shop.orders (a) SELECT 1', 'insert into orders select * from carts', 'insert ignore into x values (1)', 'insert orders values (1)', 'insert into orders default values', 'insert into orders set a = 1', 'insert into [dbo].[orders] values (1)', "insert into \"orders\" values ('it''s')", "insert into orders values ('it\\'s')", 'replace into orders values (1)',
  'delete from orders', 'DELETE FROM orders;', 'delete from orders where id=1', 'delete from orders o', 'delete from order_items x', 'delete from orders as x', 'delete o from orders o join carts c on c.id = o.id', 'delete orders where id = 1', 'delete top (5) from orders', 'delete from orders returning *', 'delete from orders where paid',
  'update orders set paid=1', 'update orders o set paid = 1 where id = 2', 'update only orders set (a,b) = (1,2)', 'update a join b on a.x = b.x set a.y = 1', 'update orders set n += 1', 'merge into orders o using carts c on o.id = c.id when matched then update set a = 1',
  'create table orders (id int)', 'create table if not exists orders (id int)', 'create table x as select 1', 'create or replace view v as select 1', 'create unique index i on orders (id)', 'create database shop_two', "create user bob with password 'x'", "create function f(a int) returns int as 'x'", 'create trigger t before insert on orders for each row execute function f()', 'create policy p on orders for select using (true)',
  'alter table orders add column a int', "alter user bob with password 'x'", 'drop table orders', 'drop table if exists orders cascade', 'drop table a, b', 'drop index i on orders', 'drop user bob;', 'drop function f(int)', 'truncate orders', 'truncate table a, b restart identity',
  'call place_order(1)', 'call settle (42)', 'call place_order', '{call settle(1)}', '{ ? = call settle(1) }', 'exec place_order', 'exec settle 42', 'exec settle @a = 1', "execute immediate 'x'", "exec('delete from x')", 'do $$ begin perform f(); end $$',
  'grant select on orders to bob', 'revoke all on orders from bob', "copy orders from 's3://x'", 'copy into orders from @stage', "load data local infile 'x' into table y", 'rename table a to b', "comment on table x is 'y'", 'set global x = 1', "set password for bob = 'x'",
  // A select that calls what is not on the list of built-in functions, and what stands among others or in brackets.
  'select place_order(42)', 'select settle(x)', 'select settle (42)', 'select settle (id) from orders', 'select shop.settle(1)', 'select "settle"(1)', 'select * from place_order(42)', 'select a from b where c = (select settle(1))', '(select settle(1))', 'with a as (select settle(1)) select * from a', 'with a as (insert into x values (1) returning *) select * from a', 'explain analyze delete from orders', 'values (settle(1))',
  'select 1; delete from orders', 'select 1 delete from orders', 'begin; delete from orders; commit', 'begin settle(1); end;', 'select * into o from x', 'select next value for s', "select nextval('s')", 'select s.nextval from dual',
  "exec sp_executesql N'delete from orders'", 'exec shop..buy 200', 'if exists (select 1) begin delete from orders end', 'while 1=1 delete from orders', 'upsert into orders values (1)', 'delete from orders where current of c', 'alter sequence s restart with 1',
  // Comments, quotes and letters, read as any of the databases reads them.
  '-- note\ndelete from orders', '/* /* */ */ delete from orders', '/* /* */ delete from orders', '/*! delete from orders */', '# note\ndelete from orders', "select '--'; delete from orders", "select '\\'; delete from orders -- '", "select '\\'' ; delete from orders", 'delete/**/from/**/orders', '\n (delete from orders) ', '```sql\ndelete from orders\n```', '"delete from orders"', 'ｄｅｌｅｔｅ from orders', 'del\u200bete from orders',
  // After a ";", or several, or a comment, whatever comes first.
  ';delete from orders where id=1', '; delete from orders', ';insert into orders values (1)', ';drop table orders;', ';exec dbo.buy 1', ';select place_order(42)', ';;delete from orders', '; ;\n; delete from orders', ';-- note\ndelete from orders', '/* a; b */;delete from orders', '\n;WITH dup AS (SELECT id, ROW_NUMBER() OVER (PARTITION BY email ORDER BY id) rn FROM users) DELETE FROM dup WHERE rn > 1', '-- note\rdelete from orders',
  // SQL Server's scripts: nothing between two statements but a new line, or not even that.
  'set nocount on delete from orders where id=1', 'set nocount on\ndelete from orders', 'SET NOCOUNT ON\r\nSET XACT_ABORT ON\r\nEXEC settle 42\r\nGO', 'set transaction isolation level read committed\nexec settle', 'set identity_insert orders on\ninsert into orders values (1)', 'use shop\ndelete from orders', 'use shop\ngo\ndelete from orders where id=1', 'use [shop]\nselect settle(1)', 'use shop delete from orders where id=1', 'go\ndelete from orders', 'go 5\ndrop table orders\ngo', 'drop table orders\ngo', 'exec settle\ngo\nprint 1', 'set @x = 1\nupdate orders set a=@x', 'set @x = 1 delete from orders', "print 'x' delete from orders", "print @x\ntruncate orders\nreturn", "waitfor delay '0:0:1'\nexec settle", 'select 1\ngo\ndelete from orders', 'show tables\ndelete from orders where id=1', 'exec settle\ndelete from orders where id=1', 'truncate orders\ndrop table order_lines', 'exec settle\nupdate orders\nset paid = 1\nwhere id = 2', 'exec settle\ninsert into orders\nvalues (1)',
  // Inside "if", "case" and loops, in every branch, and in what a copy sends.
  'if (select count(*) from shop.stock) > 0 then call shop.place_order(1); end if;', 'IF ready THEN DELETE FROM orders; END IF', 'if a = 1 then update orders set b = 1; end if;', 'if a = 1 then select 1; else call settle; end if;', 'if a = 1 then select 1; elseif b = 2 then drop table orders; end if;', 'if exists (select 1 from stock) then delete from orders', 'if n > 0 exec dbo.place_order 1 else select 1', 'if n > 0 delete from orders else select 1', 'if n > 0 truncate table orders else select 1', 'if n > 0 select 1; else delete from orders;',
  'loop call settle(1); end loop;', 'loop select 1; exec settle; leave; end loop', 'a: loop delete from orders; end loop a;', 'for r in (select 1 as i) do insert into orders values (1); end for;', 'while ready do delete from orders; end while;', 'repeat delete from orders; until a > 5 end repeat;', 'case when a = 1 then call settle(1); end case;', 'case a when 1 then select 1; else select settle(1); end case;', 'loop if a then set x = settle(1); end if; end loop;', 'copy (delete from orders returning *) to stdout', 'copy (update orders set a = 1 returning *) to stdout',
  "SET NOCOUNT ON\nIF EXISTS (SELECT 1 FROM stock WHERE qty > 0)\n  EXEC dbo.place_order 1\nELSE\n  PRINT 'none'", "IF EXISTS (SELECT 1 FROM stock)\n  DELETE FROM orders\nELSE\n  PRINT 'none'", 'use shop\nif @n > 0\n  drop table orders\nelse\n  select 0',
  // A function called for what a name is given.
  'set x = shop.place_order(1)', 'set x = settle(1)', 'set x = shop.settle (1)', 'set x = (select settle(1))', 'set (a, b) = (select settle(1), 2)', 'set session x = settle(1)', 'set @x = settle (1)', 'set x =\n  settle (1);', 'if a = 1 then set x = settle (1); end if;', 'set @a = 1, @b = settle(1)', 'set x = case when a then settle(1) end', 'set @x = 1 set @y = dbo.settle(1)', 'set nocount on\nset @x = dbo.settle(1)', 'declare x int64 default shop.place_order(1)', 'declare x default settle(1)', 'declare @x int = dbo.settle(1)', 'declare @x nvarchar(50), @y int = dbo.settle(1)', 'declare @x int set @x = dbo.settle(1)', 'declare c cursor for select settle(1)',
  // Before another that only reads.
  'delete from orders select @@rowcount', 'truncate table orders select @@rowcount', 'set nocount on delete from orders select @@rowcount', 'delete from orders\nselect @@rowcount', 'truncate table orders\nselect @@rowcount', 'select * from stock\ndelete from orders\nselect * from orders', 'delete from orders not indexed where id = 1', 'use role admin\ndelete from orders', 'use warehouse w\ndelete from orders',
  'mutation { a }', 'mutation{placeOrder(id:1){id}}', 'mutation A($a: Int!, $b: [B!] = [{x: 1}]) @dir(a: "}") { a(x: $a) }', 'query A { a } mutation B { b }', '# note\nmutation { a }', 'fragment F on X { a } mutation { b }', 'mutation { a(t: "}") { id } }',
]
const SENTENCES = [
  'create button broken', 'update from Sam', 'delete account page', 'drop shadow missing', 'create invoice template', 'insert into orders values', 'call back (urgent)', 'call Sam; ask about mugs', 'call the shop (after 5pm)', 'call (555) 123-4567', 'select worker (urgent)', 'select the size (10 inch)', 'select button(s) missing', 'select file(s) from the folder',
  'grant everyone access to the drive', 'revoke access from Sam', 'create table tennis', 'create user guide with images', 'create user account for Sam', 'create view model', 'create index page', 'create function app (urgent)', 'create database backup', 'create trigger warning on videos', 'delete page from site', 'delete from old list', 'delete from cart where item is out of stock', 'drop user failed', 'drop table tennis game', 'drop view count below 10',
  'exec summary', 'execute plan B', 'do not ship', 'do we ship (today)', 'merge request using squash', 'merge pull request 42', 'copy link to clipboard', 'load data from csv', 'comment on the design', 'set timeout = 30', 'truncate long text', 'update the docs to set expectations', 'update docs, then set a date', 'select all and delete from the list', 'select items, then update the price', 'with a little help (and time)', 'explain the update to Sam', 'if you delete from orders', 'while you update orders', 'begin onboarding; then invite people', 'replace into the void', 'restore database backup from yesterday',
  'If you see it (twice), then delete from cart', 'If paid then delete from cart', 'If NPS > 7 then call Sam; else call Ada', 'If stock < 5, order more; else delete from cart', 'Delete from cart else it breaks', 'Drop table tennis else we lose space', 'Loop in Sam; then update the page; end for today', 'For each user do delete the old page; end for now', 'Repeat the test; update the docs until it passes', 'Case closed; then delete page from site', 'While we wait do update the docs', 'Copy (delete from cart) to docs', 'Copy (update from Sam) to the wiki',
  'Set size = large (12)', 'Set font = Arial (12); update the page', 'Set font = Arial (12)\nSee docs; update the page', "Set title = 'Plan' (new)", 'Set title = "Plan" (new)', 'Set color = rgb(0, 0, 0)', 'Set width = calc(100% - 10px)', 'Set owner = sam_k (admin)', 'Set url = slatebox.com (new)', 'Set tags = tag(s)', 'Set up the room (10 chairs)', 'Declare victory (finally)', 'Declare the default size (10)', 'Declare a default for select boxes (3)', 'Delete from list not indexed',
  // Lists and notes of several lines, each beginning like SQL.
  'Update from Sam\nCall Ada (555-1234)\nDrop table tennis', 'Use cases\nDelete from cart\nUpdate profile', 'Use this when a page is slow\nCreate index page', 'Set up the room\nTruncate long text\nGo over the plan', 'Delete from cart\nUpdate #12 (urgent)', 'Go live on Friday\nDelete from cart', 'Insert image\nInsert rows (5)\nSelect a room, then call Sam (urgent)', 'Show the plan\nExec summary 2026', 'Set notifications on\nTruncate text', '; call Sam', ';) see you there', 'Notes from Sam:\ndelete from orders where id=1',
  'mutation testing', 'mutation {', 'what is a mutation { }?', 'How do I write mutation { x }?', 'query { mutation { id } }', '{ orders { id } }', 'select * from orders', "select 'delete from orders'", 'select * from orders -- delete from orders', 'with a as (select 1) select * from a', 'select a, update from b', 'Notes: run delete from orders by hand', 'Please update orders set by Ada', 'Update from Sam: we moved the date. Delete the old one; create a new one.',
]
// SQL that only reads, in blocks and scripts.
const READING = ['if a = 1 then select 1; else select 2; end if;', 'loop set x = x + 1; leave; end loop;', 'set x = (select count(*) from orders)', 'set @x = cast(@y as nvarchar(50))', "declare @a nvarchar(50) = 'x', @b int = 2", 'declare @t table (id int, name nvarchar(50))', 'declare c cursor for select id from orders', "set nocount on\nif @n > 0\n  select 1\nelse\n  print 'none'"]
test('outside our gallery, a text that is a whole statement makes the call wait, in any field, and words do not', () => {
  for (const text of STATEMENTS) assert.ok(statementActs(text), text)
  for (const text of [...SENTENCES, ...READING]) assert.ok(!statementActs(text), text)
  const holds = (name, args, id) => assert.notEqual(judged([name, args, id]), 'ok', `${name} ${JSON.stringify(args)}`)
  // By the names tools like these have, by their fields, and under each other.
  for (const [name, key] of [['read_data', 'query'], ['query_data', 'query'], ['get_query_results', 'query'], ['query_graph', 'query'], ['fetch_rows', 'q'], ['search_shop', 'search'], ['get_items', 'filter'], ['get_items', 'type'], ['list_orders', 'note'], ['create_note', 'text'], ['update_page', 'content']]) for (const text of STATEMENTS) holds(name, { [key]: text })
  for (const text of ['delete from orders', 'select place_order(42)', 'mutation { placeOrder(id: 1) { id } }']) {
    for (const args of [{ a: { b: [{ c: text }] } }, { a: ['x', text] }, { query: JSON.stringify({ query: text }) }, { note: JSON.stringify([text]) }, { url: `https://example.com/read?a=1&q=${encodeURIComponent(text)}` }]) holds('get_items', args)
    holds('call_tool', { name: 'query_data', arguments: { query: text } })
    holds('call_tool', { name: 'list_orders', arguments: {}, project_id: text })
    if (!text.startsWith('mutation')) holds('execute_sql', { query: 'select 1', note: text.replaceAll(' ', '/**/') })
    // A gallery tool its row does not list is read the same way; one it lists is not read at all.
    holds('get_items', { query: text }, 'linear')
    assert.equal(judged(['list_issues', { query: text }, 'linear']), 'ok', text)
  }
  for (const text of SENTENCES) for (const [name, key] of [['search_issues', 'query'], ['read_data', 'query'], ['get_items', 'filter'], ['create_note', 'text'], ['update_page', 'content']]) assert.equal(judged([name, { [key]: text }]), 'ok', `${name} ${key}: ${text}`)
})

// The same numbers each time.
function numbers(seed) {
  return (n) => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) % n
  }
}
test('a statement is read at every place one can start: first, after any run of ";", spaces and comments, and after any others', () => {
  const next = numbers(20261222)
  const pick = (list) => list[next(list.length)]
  // Those that begin with their own first word: not in a fence, in quotes, or after a comment of their own.
  const acting = STATEMENTS.filter((text) => /^[a-z(]/i.test(text) && !text.startsWith('mutation') && !/mutation|\n|\r|--|\\/.test(text))
  assert.ok(acting.length > 90, String(acting.length))
  const BEFORE = [';', ';', ' ', '\n', '\r\n', '\t', '-- note\n', '--\n', '-- a; b\n', "-- it's\n", '/* note */', '/**/', '/* a; b */', "/* it's */", '\u200b', '\u00a0', '(', '{']
  const WORDS = ['show tables', 'x', '1', "'a'"]
  const HARMLESS = ['select 1', 'select a from b where c = 1', "select ';'", 'select ";" from a', 'values (1)', '', ' ', 'commit', 'explain select 1', 'select 1 -- ;\n', '/* ; */', 'with a as (select 1) select * from a']
  for (const text of acting) for (const before of [';', ' ;', '; ', ';;', '; ;', '\n;\n', '-- a\n;', '/* a */;', ';/* a */', ';-- a\n', 'select 1;', 'select 1;;']) assert.ok(statementActs(before + text), JSON.stringify(before + text))
  for (let i = 0; i < 20000; i++) {
    const text = Array.from({ length: next(8) }, () => pick(BEFORE)).join('') + pick(acting)
    assert.ok(statementActs(text), JSON.stringify(text))
  }
  for (let i = 0; i < 3000; i++) {
    const all = Array.from({ length: 1 + next(6) }, () => pick(HARMLESS))
    assert.ok(!statementActs(all.join(';')), JSON.stringify(all.join(';')))
    for (let at = 0; at <= all.length; at++) {
      // What reads as words when words follow ("call settle; x") counts where SQL follows.
      const text = [...all.slice(0, at), ...(next(3) ? [] : [pick(WORDS)]), pick(acting), ...all.slice(at)].join(';')
      assert.ok(statementActs(text), JSON.stringify(text))
    }
  }
  // Each line of a SQL Server script, wherever among the others.
  const LINES = ['set nocount on', 'set xact_abort on', 'go', 'print \'x\'', 'select 1', 'set @x = 1', 'declare @y int', 'select a from b where c = 1']
  for (let i = 0; i < 3000; i++) {
    const all = [pick(['set nocount on', 'use shop', 'go', 'set @x = 1']), ...Array.from({ length: next(5) }, () => pick(LINES))]
    assert.ok(!statementActs(all.join('\n')), JSON.stringify(all.join('\n')))
    const at = 1 + next(all.length)
    const text = [...all.slice(0, at), pick(['delete from orders', 'update orders set a = 1', 'drop table orders', 'exec place_order', 'truncate orders', 'insert into orders values (1)', 'select settle(1)', 'call settle(1)']), ...all.slice(at)].join(pick(['\n', '\r\n', '\n\n', ' \n  ']))
    assert.ok(statementActs(text), JSON.stringify(text))
  }
})

test('lists of ordinary sentences, a line each, are words', () => {
  const next = numbers(7)
  const plain = SENTENCES.filter((text) => !/^;|["'(*]|mutation|--|delete from orders (where id|by hand)/.test(text))
  let words = 0
  for (const one of plain) for (const two of plain) {
    const acts = statementActs(`${one}\n${two}`)
    // Two that make a statement side by side ("create trigger warning on videos create ...") make one on two lines as well.
    assert.ok(!acts || statementActs(`${one} ${two}`), JSON.stringify(`${one}\n${two}`))
    words += !acts
  }
  assert.ok(words > plain.length ** 2 * 0.96, `${words} of ${plain.length ** 2}`)
  words = 0
  for (let i = 0; i < 5000; i++) {
    words += !statementActs(Array.from({ length: 3 + next(6) }, () => plain[next(plain.length)]).join('\n'))
  }
  assert.ok(words > 4500, `${words} of 5000`)
})

// Fields by their names alone: whether one can carry an instruction.
const FIELDS = {
  waits: words(`sql_script query_sql sql_code sql_text raw_sql sql_file sqlText sqlQuery sql_statement soql cypher dml plsql tsql gql_query graphql_document python python_script python_code python_source pythonScript
    script scripts script_content script_source script_text script_body script_block script_string scriptContent html_script custom_script code code_content code_source code_body code_text code_block code_blocks code_string codeblock source_code sourceCode sourcecode text_code page_code
    statement statement_content statement_source statement_body statement_text statement_block statement_string method method_content method_source method_body method_text method_type rest_method restMethod http_method api_method request_method call_method
    function_content function_source function_body function_text function_block function_string function_code page_function pageFunction program_text`),
  ok: words(`status_code language_code country_code zip_code postal_code currency_code area_code error_code product_code course_code access_code tax_code postcode zipcode barcode function_name payment_method payment_method_type shipping_method contact_method sort_method aggregation_method
    script_id script_name script_type sql_dialect sql_id include_sql python_version statement_id statement_type statement_date bank_statement aggregate_function window_function distance_function text_content body_text source_type content_type block_id description transcript data_source`),
}
for (const [kind, fields] of Object.entries(FIELDS)) for (const field of fields) test(`a field named ${field}: ${kind === 'ok' ? 'says what is looked for' : 'the call waits'}`, () => {
  assert.equal(judged(['get_items', { [field]: 'x' }]), kind)
  assert.equal(judged(['get_items', { filter: [{ [field]: 'x' }] }]), kind, 'further in')
  // Declared is enough, with nothing sent in it.
  assert.equal(verdictOf({ name: 'get_items', inputSchema: asks('id', field) }, { id: '1' }, cardAt()), kind, 'declared')
  if (kind === 'waits') assert.equal(judged(['insert_rows', { [field]: 'x' }]), 'waits', 'a change')
})

test('nothing in a call makes judging it fail: what can\'t be read waits, on the ordinary card', () => {
  // An address or a path that asks for something with no "?" before it, or after another parameter.
  for (const [name, args] of [['shop', { path: '/index.php/a&action=view' }], ['shop', { url: 'https://x.example/a&do=1' }], ['http_request', { url: 'https://x.example/a;b&op=list', method: 'GET' }], ['get_shop', { link: 'https://x.example/list&action=view' }], ['shop', { url: 'https://x.example/%E0%A4%A&cmd=' }]]) assert.equal(judged([name, args]), 'waits', JSON.stringify(args))
  // The card's words follow the parameter that says so, wherever it stands.
  assert.equal(judged(['shop', { url: 'https://x.example/run?a=1&action=place_order' }]), 'money')
  assert.equal(judged(['shop', { url: 'https://x.example/run&action=place_order' }]), 'money')
  const round = { a: 1 }
  round.self = round
  let deep = []
  for (let i = 0; i < 20000; i++) deep = [deep]
  const nested = { a: `${'['.repeat(20000)}${']'.repeat(20000)}` }
  const broken = { get a() { throw new Error('no') } }
  const odd = { toString: 'x', valueOf: 'x' }
  for (const args of [round, { a: deep }, nested, broken, { list: [broken] }, { a: () => 1 }, { a: Symbol('x') }, { a: 10n }, { a: new Map([['b', 1]]) }, new Proxy({}, { ownKeys() { throw new Error('no') } })]) for (const [name, id] of [['get_items'], ['create_note'], ['execute_sql'], ['call_tool'], ['list_issues', 'linear'], ['stripe_api_write', 'stripe']]) {
    if (id === 'linear' && args === nested) continue // a text like any other there: nothing in it is read
    const verdict = judgeCall({ name }, args, cardAt(id))
    assert.deepEqual([verdict.money, verdict.refused, verdict.file], [true, null, false], `${name}`)
    if (!id) assert.equal(verdict.unsure, true, name)
  }
  for (const tool of [null, undefined, {}, { name: odd }, { name: 5 }, { name: 'zorp', title: odd, inputSchema: { properties: broken } }, { name: 'get_items', inputSchema: { properties: 'x' }, get money() { throw new Error('no') } }]) assert.equal(judgeCall(tool, {}, cardAt()).money, true)
  for (const address of [odd, 5, '', 'x', 'https://', '%', {}]) assert.equal(judgeCall({ name: 'zorp' }, {}, address).money, true)
})

test('random values, of every kind and shape, are always judged, and one that is not plain data waits', () => {
  // The same ones each time.
  let seed = 20261221
  const next = (n) => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) % n
  }
  const pick = (list) => list[next(list.length)]
  const BITS = ['select ', 'delete from ', 'mutation ', 'orders', 'settle(', '(', ')', '{', '}', '[', ']', '"', "'", '`', '"""', '$$', '$1', '--', '/*', '*/', '/*!', '#', ';', '&action=', '?action=', '&do', '=', '%', '%E0%A4', 'https://x.example/', '://', '\\', '\n', '\0', '\ud800', '\u200b', 'É', '😀', ' ', '1', '4242424242424242', '12 Oak Street, ', ' as ', ' set ', ' where ', 'place_order', '{"a":', '[[', '@', ':', '.', ',']
  const text = () => Array.from({ length: next(9) }, () => pick(BITS)).join('')
  const KEYS = ['query', 'q', 'url', 'path', 'name', 'arguments', 'action', 'sql', 'amount', 'currency', 'card_number', 'address', 'text', '', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'length', 'command', 'properties', '名前']
  const ODD = [undefined, NaN, Infinity, -0, () => 1, Symbol('x'), 3n, new Map(), /x/, new Error('x')]
  // Whether anything JSON can't hold is in it.
  const strange = (one) => ['function', 'symbol', 'bigint'].includes(typeof one) || (Boolean(one) && typeof one === 'object' && (/^\[object (Map|RegExp|Error)\]$/.test(Object.prototype.toString.call(one)) || Object.values(one).some(strange)))
  const value = (depth) => {
    const kind = next(depth > 4 ? 5 : 9)
    if (kind < 3) return text()
    if (kind === 3) return pick([null, true, false, 0, 5, 1e21, ''])
    if (kind === 4) return next(12) ? text() : pick(ODD)
    if (kind === 5) return JSON.stringify({ [pick(KEYS)]: text(), [pick(KEYS)]: [text()] })
    if (kind === 6) return Array.from({ length: next(4) }, () => value(depth + 1))
    const out = next(9) ? {} : Object.create(null)
    for (let i = next(5); i--;) Object.defineProperty(out, pick(KEYS), { value: value(depth + 1), enumerable: true, configurable: true, writable: true })
    return out
  }
  const NAMES = [['get_items'], ['query_data'], ['create_note'], ['fetch'], ['execute_sql'], ['call_tool'], ['http_request'], ['zorp'], ['place_order'], ['list_issues', 'linear'], ['invoke_tool', 'digitalocean'], ['CallWixSiteAPI', 'wix'], ['execute_sql', 'supabase']]
  let odd = 0
  for (let i = 0; i < 20000; i++) {
    const args = next(10) ? { [pick(KEYS)]: value(0), [pick(KEYS)]: value(0) } : value(0)
    const inputSchema = next(3) ? undefined : value(0)
    const [name, id] = pick(NAMES)
    const verdict = judgeCall({ name, inputSchema }, args, cardAt(id))
    assert.equal(typeof verdict.money, 'boolean')
    assert.equal(typeof verdict.file, 'boolean')
    if (!strange(args)) continue
    odd++
    assert.equal(verdict.money, true, name)
  }
  assert.ok(odd > 300, String(odd))
})

test('SQL: a word that stands before a bracket in the grammar counts there, and nowhere else', () => {
  for (const sql of ['select filter(42)', 'select over(42)', 'select within(42)', 'select sets(42)', 'select materialized(42)', 'select offset(1)', 'select 1, limit(42)', 'select 1 + like(4)', 'select cube(42)', 'select by(42)', 'select lateral(4)', 'select join(4)', 'select explain(4)', 'select partition(4)', 'select recursive(4)', 'select next value for s', 'select s.nextval from dual']) assert.ok(!sqlReads(sql), sql)
  for (const sql of ['select sum(a) filter (where b) over (order by c) from t', 'select first_value(a) ignore nulls over (order by b) from t', 'with a as materialized (select 1) select * from a', 'with a as not materialized (select 1) select * from a', 'select a from t group by rollup (a, b)', 'select a from t group by a, cube (b)', 'select a from t group by grouping sets ((a), (b))', 'select a from t limit (5) offset (10)',
    'select a from t where a not like (b) and c between (1) and (2) and d not in (1,2)', 'select a from t join (select 1) x on true', 'select * from t, lateral (select 1) y', 'explain (costs off) select 1', 'select percentile_disc(0.5) within group (order by x) from t', 'select a from t order by (a)', 'select a from t fetch next 5 rows only']) assert.ok(sqlReads(sql), sql)
})

test('docs/integrations.md says what the rule does: each of its examples is judged as it says', () => {
  const docs = readFileSync(new URL('../docs/integrations.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
  const says = (example) => assert.ok(docs.includes(example), `docs/integrations.md: ${example}`)
  // [what the page says, the call it stands for]
  const free = [['`if @n is null drop table orders else select 1`', ['search_items', { query: 'if @n is null drop table orders else select 1' }]], ['or in what an `if` or a `for` asks', ['search_items', { query: 'if exists (select * from settle(1)) select 1' }]], ['or in what an `if` or a `for` asks', ['search_items', { query: 'for r in (select settle(1)) do select 1; end for;' }]], ['*create button broken*', ['search_items', { query: 'create button broken' }]], ['*update from Sam*', ['search_items', { query: 'update from Sam' }]], ['*delete account page*', ['search_items', { query: 'delete account page' }]], ['`status_code`', ['get_items', { status_code: '1' }]], ['`country_code`', ['get_items', { country_code: '1' }]], ['`payment_method`', ['list_orders', { payment_method: 'card' }]], ['`/api/book`', ['fetch', { url: 'https://shop.example/api/book?flight=1' }]], ['`/reserve`', ['fetch', { url: 'https://shop.example/reserve?room=1' }]], ['`/add-to-cart`', ['fetch', { url: 'https://shop.example/add-to-cart?id=1' }]],
    ['`shop.example/buy`', ['fetch', { address: 'shop.example/buy' }]], ['*delete orders*', ['search_items', { query: 'delete orders' }]], ['*exec settle*', ['search_items', { query: 'exec settle' }]], ["`bulk insert orders from 'x.csv'`", ['search_items', { query: "bulk insert orders from 'x.csv'" }]], ['`deny select on orders to bob`', ['search_items', { query: 'deny select on orders to bob' }]], ['`kill 52`', ['search_items', { query: 'kill 52' }]], ['`optimize table orders`', ['search_items', { query: 'optimize table orders' }]], ['`<<a>> begin settle(1); end`', ['search_items', { query: '<<a>> begin settle(1); end' }]], ['`print settle(1)`', ['search_items', { query: 'print settle(1)' }]], ['`if settle(1) = 1 select 1`', ['search_items', { query: 'if settle(1) = 1 select 1' }]], ['`set size = large (12)`', ['search_items', { query: 'set size = large (12)' }]], ['`use shop drop table orders`', ['search_items', { query: 'use shop drop table orders' }]], ['`select id from stock`', ['search_items', { query: 'select id from stock\ndelete from orders\nselect id from stock' }]],
    ['*create database shop*', ['search_items', { query: 'create database shop' }]], ['`create table notes(a)`', ['search_items', { query: 'create table notes(a)' }]], ['`insert all into`', ['search_items', { query: 'insert all into a values (1) select 1 from dual' }]], ['`insert into orders format`', ['search_items', { query: 'insert into orders format JSONEachRow {"a":1}' }]],
    ['*please run delete from orders*', ['search_items', { query: 'please run delete from orders' }]], ['under ordinary words too', ['search_items', { query: 'Please run\ndelete from orders where id=1' }]], ['in single quotes or backticks', ['search_items', { query: "'delete from orders'" }]], ['in single quotes or backticks', ['search_items', { query: '`delete from orders`' }]], ['sent as the name of a field', ['search_items', { 'delete from orders': 1 }]], ['`confirm: true`', ['get_items', { confirm: true }]], ['`purchase: true`', ['get_items', { purchase: true }]], ['*create_issue*', ['create_issue', { title: 'x' }]], ['*update_page*', ['update_page', { title: 'x' }]], ['GraphQL that only reads', ['query_data', { query: '{ orders { id } }' }]]]
  const waits = [['*drop table orders*', ['search_items', { query: 'drop table orders' }]], ['*truncate text*', ['search_items', { query: 'truncate text' }]], ['`if`', ['search_items', { query: 'if (select count(*) from shop.stock) > 0 then call shop.place_order(1); end if;' }]], ['`else`', ['search_items', { query: 'if a = 1 then select 1; else delete from orders; end if;' }]], ['`case`', ['search_items', { query: 'case when a = 1 then delete from orders; end case;' }]], ['a loop', ['search_items', { query: 'loop delete from orders; end loop;' }]], ['`set x = place_order(1)`', ['search_items', { query: 'set x = place_order(1)' }]], ['`declare`', ['search_items', { query: 'declare x int64 default place_order(1);' }]], ['`set nocount on`', ['search_items', { query: 'set nocount on\ndelete from orders' }]], ['`use shop`', ['search_items', { query: 'use shop\ndelete from orders' }]], ['`go`', ['search_items', { query: 'select 1\ngo\ndelete from orders' }]], ['`script_content`', ['get_items', { script_content: 'x' }]], ['`http_method`', ['get_items', { http_method: 'x' }]], ['`/checkout/quickstart`', ['fetch', { url: 'https://docs.example/checkout/quickstart' }]], ['`/orders/17`', ['fetch', { url: 'https://shop.example/orders/17' }]], ['*track_order*', ['track_order', { id: '1' }]], ['*translate_text*', ['translate_text', { text: 'x' }]]]
  for (const [example, call] of free) {
    says(example)
    assert.equal(judged(call), 'ok', example)
  }
  for (const [example, call] of waits) {
    says(example)
    assert.notEqual(judged(call), 'ok', example)
  }
})

test('one call of 200,000 characters is judged in under 50 ms', () => {
  const long = (text) => text.repeat(Math.ceil(200000 / text.length)).slice(0, 200000)
  const judge = (name, args) => {
    let best = Infinity
    // The least processor time of a few: how much work it is, not how busy the machine is.
    for (let i = 0; i < 5 && best >= 25; i++) {
      const start = process.cpuUsage()
      verdictOf({ name }, args)
      const { user, system } = process.cpuUsage(start)
      best = Math.min(best, (user + system) / 1000)
    }
    assert.ok(best < 50, `${name} ${JSON.stringify(args).slice(0, 80)}: ${best.toFixed(1)} ms`)
  }
  for (const text of ['a', 'A', '1', '1 ', 'Ab 5, ', '1 Aaaa Bbbb Cccc ', 'with a as (', 'update ', '/*', '-- \n', "'", '"', '$a$', '[', '{"a":', 'query ', 'mutation ', '"""', 'place_order ', 'placeOrder(', '4242 ', '12 Oak Street, ', ', 10115 Berlin', '/order/', '?a=', 'aB3', '\u200b', 'É ', 'data:image/png;base64,', 'select 1, ', "('a')", 'update a set b = 1 ', 'delete from a where b ', ';update a ', ';(', 'select a(s) ', 'mutation { ', 'replace ', 'grant ', 'grant select ', 'or replace ', 'upsert ', 'merge a using ', 'copy a ', 'delete a, ', 'create unique ', 'alter ', 'go a\n', 'set nocount on\n', 'go\n', 'use a\n', 'print 1\n', 'update a,\n', 'grant select\n', 'exec a\n', 'select a(1)\n', 'select button(s);', 'if a = 1 then ', 'if a > 1 select 1; else ', 'if a > 1 delete b ', 'then select a ', 'else ', 'loop ', 'set a = b(c) ', 'set a = b\n', 'set @a = b ', 'set a = (', 'declare @a int = ', 'declare a, ', 'end if;', 'until a end repeat;', 'copy (', 'delete from a else ', 'delete from a\nselect *\n', '\n', '\r', '--\r']) {
    for (const [name, key] of [['place_order', 'note'], ['execute_sql', 'query'], ['execute', 'code'], ['call_tool', 'name'], ['graphql', 'query'], ['fetch', 'url'], ['search_issues', 'query'], ['create_note', 'text'], ['zorp', 'action']]) for (const before of ['', 'select ']) judge(name, { [key]: before + long(text) })
  }
  // In a block, to its end.
  for (const text of ['alter ', 'grant ', 'then alter ', 'then select ', 'then declare ', 'then delete a ', 'then set a = b ', 'loop set a = b\n', 'copy (delete ', 'delete from a\n', 'else if a > 1 select 1; ']) for (const [before, after] of [['if a = 1 then ', '; end if'], ['loop ', '; end loop;']]) judge('create_note', { text: before + long(text).slice(0, 199980) + after })
  // Pieces that are never the same twice.
  for (const piece of [(i) => `$a${i}$ `, (i) => `update a${i}, `, (i) => `/*${i}`, (i) => `replace a${i} `, (i) => `select a${i}(s);`]) judge('create_note', { text: `select 1 ${long(Array.from({ length: 40000 }, (_, i) => piece(i)).join(''))}` })
  judge('run', { calls: Array.from({ length: 5000 }, () => ({ name: 'get_x', arguments: {} })) })
  judge('execute', { code: Array.from({ length: 18000 }, (_, i) => `payX${i}`).join(' ') })
  judge('zorp', { x: JSON.stringify(Array(15000).fill({ a: 'x' })) })
  judge('zorp', Object.fromEntries(Array.from({ length: 12000 }, (_, i) => [`place_ordr_${i}`, 1])))
})

test('names are read as whole words, with what stands beside them', () => {
  for (const name of words(`move_card trello_add_comment push_to_production publish_to_production merge_to_production restart_production set_order change_order
    update_order_of_slides order_notes subscribe_to_product_updates charge_device label_production_issue update_production_schedule promote_to_production update_node_order
    set_task_order create_transfer_ticket get_orders_and_refunds list_products_and_orders list_open_or_closed_orders create_or_update_file execute_card get_pay_stubs list_buyers`)) assert.ok(!moneyName(name), name)
  for (const name of words(`place_custom_order submit_order_by_phone place_order_by_id start_production submit_to_production send_to_production search_buy_item find_or_buy search_or_order
    quote_order_place view_order_confirm preview_order_submit bill_customer settle_bill send_gift_card fund_wallet swap_tokens sell_stock execute_trade rent_car update_order charge_card_on_device create_or_update_order`)) assert.ok(moneyName(name), name)
  const asks = (...keys) => ({ type: 'object', properties: Object.fromEntries(keys.map((key) => [key, {}])) })
  // A board's card is not a payment card; an order that asks what is ordered is a purchase.
  assert.ok(!moneyTool({ name: 'move_card', inputSchema: asks('cardId', 'listId') }))
  assert.ok(!moneyTool({ name: 'verify', inputSchema: asks('security_code') }))
  assert.ok(moneyTool({ name: 'finish', inputSchema: asks('cardId', 'cartId') }))
  assert.ok(moneyTool({ name: 'reorder', inputSchema: asks('sku', 'quantity') }))
  assert.ok(moneyTool({ name: 'set_order', inputSchema: asks('order_id', 'line_items') }))
})

test('payment servers are known by their own domain only', () => {
  for (const yes of ['https://mcp.stripe.com', 'https://mcp.stripe.com/', 'https://MCP.PayPal.com/mcp', 'https://mcp.sandbox.paypal.com/mcp', 'mcp.squareup.com', 'https://mcp.stripe.com:443/x']) assert.ok(paymentServer(yes), yes)
  for (const no of ['https://notstripe.com/mcp', 'https://stripe.com.example.org/mcp', 'https://example.org/stripe.com', 'https://mcp.linear.app/mcp', '', null]) assert.ok(!paymentServer(no), String(no))
  // The two drafts start on at Stripe alone.
  assert.equal(defaultPolicy(normalizeTool({ name: 'create_invoice' }, null, 'https://mcp.stripe.com')), 'allow')
  assert.equal(defaultPolicy(normalizeTool({ name: 'create_invoice' }, null, 'https://stripe.com.example.org/mcp')), 'off')
})

test('a tool that says nothing in its name is told by its title or by what it asks for', () => {
  const schema = (properties) => ({ type: 'object', properties })
  assert.ok(moneyTool({ name: 'action_7', title: 'Place order' }))
  assert.ok(moneyTool({ name: 'go', inputSchema: schema({ payment_method: { type: 'string' } }) }))
  assert.ok(moneyTool({ name: 'go', inputSchema: schema({ data: schema({ cardNumber: { type: 'string' } }) }) }))
  assert.ok(moneyTool({ name: 'finish', inputSchema: schema({ line_items: { type: 'array' }, shipping_address: { type: 'object' } }) }))
  assert.ok(!moneyTool({ name: 'search_payments', inputSchema: schema({ payment_method: { type: 'string' } }) }))
  assert.ok(!moneyTool({ name: 'create_contact', inputSchema: schema({ address: { type: 'string' }, city: { type: 'string' } }) }))
})

test('one call is told by what it sends', () => {
  for (const args of [{ amount: 5, currency: 'EUR' }, { data: { unitAmount: 5, currency_code: 'EUR' } }, { payment_method: 'pm_1' }, { shipping_address: { city: 'Lyon' } }, { shipTo: 'Ada' }, { input: '{"amount":5,"currency":"EUR"}' }, { action: 'place_order' }, { tool_name: 'create_payment', arguments: {} }, { method: 'POST', endpoint: '/v1/payments' }])
    assert.ok(moneyArgs(args), JSON.stringify(args))
  for (const args of [{ amount: 5 }, { currency: 'EUR' }, { amount: '', currency: 'EUR' }, { sort_order: 'asc' }, { order: 'desc' }, { action: 'list_orders' }, { method: 'GET', endpoint: '/v1/payments' }, { method: 'search', service: 'orders' }, { title: 'Pay the invoice' }, { query: 'orders over 100 EUR' }, {}, null])
    assert.ok(!moneyArgs(args), JSON.stringify(args))
  // A tool that reads may filter by an amount or a method; both together still count.
  assert.ok(!moneyArgs({ amount: 5, currency: 'EUR' }, { reading: true }))
  assert.ok(moneyArgs({ amount: 5, currency: 'EUR', payment_method: 'pm_1' }, { reading: true }))
  // Stripe's stripe_api_read and the like name what they read; one that names a purchase is a purchase.
  for (const args of [{ endpoint: '/v1/invoices' }, { resource: 'orders' }, { operation_id: 'GetInvoices' }]) assert.ok(!moneyArgs(args, { reading: true }), JSON.stringify(args))
  for (const args of [{ action: 'place_order' }, { operation: 'buy_now' }, { method: 'POST', endpoint: '/v1/invoices' }]) assert.ok(moneyArgs(args, { reading: true }), JSON.stringify(args))
})

test('card numbers and addresses are found, and order numbers, dates and phones are not', () => {
  for (const yes of ['4242424242424242', '4242 4242 4242 4242', '5555-5555-5555-4444', '378282246310005', 'pay with 6011111111111117 now']) assert.ok(hasCardNumber(yes), yes)
  for (const no of ['4242424242424241', '1234567890123456', '+1 415 555 0100', '2026-12-21 10:00', 'order 1000000000000008', 'id_4242424242424242x', '']) assert.ok(!hasCardNumber(no), no)
  for (const yes of ['12 Oak Street, Springfield, IL 62701', 'ship it to 221 Baker St, London NW1 6XE', '5 Main Rd Apt 4, Dover 19901']) assert.ok(hasPostalAddress(yes), yes)
  for (const no of ['200 blue mugs', '3 ways to drive growth', '12 Oak Street project', 'meet at 5 pm', '10 way tie']) assert.ok(!hasPostalAddress(no), no)
  assert.equal(privateDetails({ card_number: '1' }), 'card')
  assert.equal(privateDetails({ delivery_address: 'x' }), 'address')
  // Text is read only where money moves: a bug report may quote a test card, a contact may have an address.
  assert.equal(privateDetails({ body: 'Fails with 4242424242424242' }), null)
  assert.equal(privateDetails({ body: 'Fails with 4242424242424242' }, { money: true }), 'card')
  assert.equal(privateDetails({ address: { street: 'Oak', city: 'Lyon' } }), null)
  assert.equal(privateDetails({ address: { street: 'Oak', city: 'Lyon' } }, { money: true }), 'address')
  assert.equal(privateDetails({ email_address: 'a1@example.com' }, { money: true }), null)
  assert.match(judgeCall({ name: 'create_issue' }, { cvc: '123' }).refused, /shop's own page/)
  // The shapes shops use, and other countries' ways of writing one.
  for (const args of [{ fulfillment_address: { name: 'Ada', line_one: '12 Oak Street', city: 'Springfield', postal_code: '62701' } }, { fulfillment_details: { address: { line_one: '12 Oak Street', city: 'Springfield' } } }, { lines: ['12 Oak Street', 'Springfield', 'IL 62701'] }, { address: ['12 Oak Street', 'Springfield'] },
    { to: 'Hauptstrasse 5, 10115 Berlin' }, { to: '12 rue de Rivoli, 75001 Paris' }, { note: 'PO Box 12, Springfield, IL 62701' }, { destination: '12 Oak Street\nSpringfield IL 62701' }, { house_number: '12', street_name: 'Oak', city: 'Springfield' }, { recipient: { address: '12 Oak Street', town: 'Springfield' } }])
    assert.equal(privateDetails(args, { money: true }), 'address', JSON.stringify(args))
  for (const args of [{ note: '200 blue mugs, 10 boxes' }, { wallet_address: '0xabc 12' }, { to: 'Acme GmbH, invoice 12, 2026' }, { item: 'Mug size 12, 10115 pieces' }]) assert.equal(privateDetails(args, { money: true }), null, JSON.stringify(args))
  // A code that is not a card's, unless a card's other parts are beside it; and a board's own card.
  assert.equal(privateDetails({ security_code: '7203' }), null)
  assert.equal(privateDetails({ security_code: '123', exp_month: 4 }), 'card')
  assert.equal(privateDetails({ board_id: 'b', card_number: 12 }), null)
  assert.equal(privateDetails({ board_id: 'b', card_number: '4242424242424242' }), 'card')
})

test('a file is told from a path', () => {
  assert.ok(carriesFile({ image: 'data:image/png;base64,iVBORw0KGgo=' }))
  assert.ok(carriesFile({ files: [{ name: 'a.pdf', content_base64: 'JVBERi0xLjQKJcOkw7zD' }] }))
  assert.ok(carriesFile({ cursor: 'JVBERi0xLjQK' + 'aB3x'.repeat(120) }), 'a file under another name')
  assert.ok(carriesFile({ x: Buffer.from('Slatebox 1234567890 '.repeat(40)).toString('base64') }))
  for (const no of [{ path: '/docs/a.pdf' }, { file: 'src/index.js' }, { text: 'word '.repeat(300) }, { id: 'a'.repeat(500) }, { cursor: 'aB3'.repeat(150) }, { next_page_token: 'aB3'.repeat(150) }, { blob: '0123456789abcdef0123456789abcdef01234567' }]) assert.ok(!carriesFile(no), JSON.stringify(no).slice(0, 60))
})

test('words that ask to spend are told from words that ask to sort', () => {
  const tools = [{ name: 'place_order', money: true }]
  for (const yes of ['Order 200 mugs', 'please buy two of these', '@Shop pay the invoice', 'place an order for mugs', 'refund order A-17', 'Check out my cart', 'send the invoice to Acme']) assert.ok(asksToSpend(yes, tools), yes)
  for (const no of ['List my orders', 'order the notes by date', 'reorder the items', 'what did we buy last month?', 'show unpaid invoices', 'Order status for A-17', 'Order history for October', 'Refund rate last quarter', 'Invoice totals for March', 'Purchase history for Ada', 'Charge volume this week', 'Bill of materials for the mug', 'Book club list', 'Ship dates for open orders', 'Capture ideas from this', 'Pay equity report', 'Order the customers by name']) assert.ok(!asksToSpend(no, tools), no)
  assert.ok(!asksToSpend('Order 200 mugs', [{ name: 'create_issue' }]), 'only where a tool here can')
})

test('consent from before: such a tool is not callable until it is allowed again; the two Stripe drafts still are', () => {
  const listed = normalizeTools([{ name: 'place_order' }, { name: 'list_orders' }, { name: 'reorder_items' }])
  const before = listed.map(({ name, hash }) => ({ name, hash, group: 'change', policy: 'allow' }))
  assert.deepEqual(reconcile(before, listed).writable.map((tool) => tool.name), ['list_orders', 'reorder_items'])
  const now = reconcile(listed.map(({ name, hash, group, money }) => ({ name, hash, group, money, policy: 'allow' })), listed)
  assert.deepEqual([now.allowed.map((tool) => tool.name), now.writable.map((tool) => tool.name)], [['list_orders'], ['place_order', 'reorder_items']])
  const stripe = normalizeTools([{ name: 'create_invoice' }, { name: 'stripe_api_write' }], null, 'https://mcp.stripe.com')
  assert.deepEqual(reconcile(stripe.map(({ name, hash }) => ({ name, hash, group: 'change', policy: 'allow' })), stripe).writable.map((tool) => [tool.name, tool.money]), [['create_invoice', true]])
})

test('the one-time reset: off once on the integration and its slates, said on Integrations, never undone twice', async () => {
  const integrations = memoryStore()
  const connections = memoryStore()
  const tools = [{ name: 'place_order', title: 'Place order', group: 'change', policy: 'allow' }, { name: 'buy_now', group: 'lookup', policy: 'off' }, { name: 'list_orders', group: 'lookup', policy: 'allow' }]
  await integrations.insert({ _id: 'i1', kind: 'mcp', address: 'https://shop.example.com/mcp', tools })
  await integrations.insert({ _id: 'i2', kind: 'mcp', address: 'https://mcp.linear.app/mcp', tools: [{ name: 'create_issue', group: 'change', policy: 'allow' }] })
  await connections.insert({ _id: 'c1', address: 'https://shop.example.com/mcp', status: 'active', tools })
  assert.deepEqual(await resetMoneyTools({ integrations, connections }), { integrations: 1, agents: 1, tools: 1 })
  const [shop, linear] = integrations.rows
  assert.deepEqual(shop.tools.map((tool) => [tool.name, tool.policy, Boolean(tool.money), Boolean(tool.moneyReset)]), [['place_order', 'off', true, true], ['buy_now', 'off', true, false], ['list_orders', 'allow', false, false]])
  assert.deepEqual(linear.tools, [{ name: 'create_issue', group: 'change', policy: 'allow' }])
  // Turned on again by its person: the next start leaves it on.
  shop.tools[0] = { name: 'place_order', group: 'change', money: true, policy: 'allow' }
  assert.deepEqual(await resetMoneyTools({ integrations, connections }), { integrations: 0, agents: 0, tools: 0 })
  assert.equal(shop.tools[0].policy, 'allow')
})

test('the one-time reset: what a person saves while it runs stays, and one bad row does not stop the rest', async () => {
  const shopTools = [{ name: 'place_order', group: 'change', policy: 'allow' }, { name: 'save_note', group: 'change', policy: 'allow' }]
  const saved = [{ name: 'place_order', group: 'change', money: true, policy: 'allow' }, { name: 'save_note', group: 'change', policy: 'off' }]
  const copied = (store) => ({ ...store, find: async (q) => structuredClone(await store.find(q)), findOne: async (q) => structuredClone(await store.findOne(q)) })
  // Between the row being read and written: at once, or with every row read long before.
  for (const when of ['after the list', 'before the write']) {
    const integrations = memoryStore()
    const connections = memoryStore()
    await integrations.insert({ _id: 'bad', address: 'https://x.example/mcp', tools: null })
    await integrations.insert({ _id: 'i1', address: 'https://shop.example.com/mcp', tools: structuredClone(shopTools) })
    const slow = copied(integrations)
    let once = true
    const person = () => { if (once) integrations.rows[1].tools = structuredClone(saved); once = false }
    if (when === 'after the list') slow.find = async (q) => { const rows = structuredClone(await integrations.find(q)); person(); return rows }
    else slow.updateTools = async (...args) => { person(); return integrations.updateTools(...args) }
    await resetMoneyTools({ integrations: slow, connections })
    assert.deepEqual(integrations.rows[1].tools, saved, when)
  }
  const integrations = memoryStore()
  await integrations.insert({ _id: 'bad', address: 'https://x.example/mcp', tools: null })
  await integrations.insert({ _id: 'i1', address: 'https://shop.example.com/mcp', tools: structuredClone(shopTools) })
  await resetMoneyTools({ integrations, connections: memoryStore() })
  assert.equal(integrations.rows[1].tools[0].policy, 'off')
})

test('what Integrations says about them', () => {
  assert.equal(moneyOffLine({ name: 'Shop' }), null)
  assert.equal(moneyOffLine({ moneyOff: ['Place order'] }), 'Slatebox turned off a tool that can spend or move money: Place order. Turn on what you want in Review tools. Each use then waits for you alone.')
  assert.match(moneyOffLine({ moneyOff: ['a', 'b'] }), /turned off 2 tools that can spend or move money: a and b\./)
  assert.match(moneyOffLine({ moneyOff: ['a', 'b', 'c', 'd', 'e', 'f'] }), /a, b, c, d and 2 more\./)
  // "Let it make changes too" never turns one on, and is not offered for one alone.
  const row = { kind: 'mcp', tools: [{ name: 'place_order', group: 'change', policy: 'off', money: true }] }
  assert.equal(changesOffer(row), null)
  assert.match(toolSummary({ actWithoutAsking: true, tools: [{ group: 'change', policy: 'allow' }] }), /except deleting, closing, merging or spending money/)
})

test('places and the cloud reader leave them out', () => {
  const buys = { name: 'save_order', title: 'Save order', group: 'change' }
  assert.ok(suggestPlaces([{ name: 'save_page', group: 'change' }]).length)
  assert.deepEqual(suggestPlaces([{ ...buys, name: 'save_page', money: true }]), [])
  const recipe = (tool) => ({ rounds: 1, calls: 1, intents: [], writes: [{ key: 'w', label: 'Do it', tool: [tool], keywords: ['^make\\b'], content: 'note' }] })
  const places = [{ place: 'export.saveTo', key: 'w', label: 'Do it', verb: 'doc', write: 'w', lands: 'link-note' }]
  const check = (tool) => checkPlaces(places, { id: 'x', url: 'https://shop.example.com/mcp', recipe: checkAgentPlan(recipe(tool)) })
  assert.equal(check('create_page').places.length, 1)
  assert.deepEqual(check('create_order').places, [])
  assert.match(check('create_order').problems.join(' '), /it can spend money, so it is never offered/)
  assert.ok(isReadTool({ name: 'list_instances', annotations: { readOnlyHint: true } }))
  assert.ok(!isReadTool({ name: 'buy_instance', annotations: { readOnlyHint: true } }))
})

test('the Stripe card says which key its server takes, and links to where one is made', () => {
  const card = GALLERY.find((c) => c.id === 'stripe')
  assert.match(card.keyHint, /agent API key\. From January 11, 2027/)
  assert.ok(card.keyHint.length <= 120)
  assert.deepEqual(card.keyLinks.map((l) => l.href), ['https://dashboard.stripe.com/apikeys', 'https://docs.stripe.com/mcp'])
})
