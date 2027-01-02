// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The tools of the integrations in our own gallery that Slatebox knows, by integration and exact tool name:
//   lookup  only looks something up; its words are never read as anything else
//   change  an ordinary change: a card, as any change is
//   sql     runs the SQL it is given (sql-read.mjs says which SQL only reads)
//   tool    runs another tool it is given the name of
//   api     sends a request to its vendor's own API (host)
// Names read 2026-12-21: from the server's own tool list where it is open, from its vendor's docs where it
// signs people in first, and otherwise those our own cards call. A tool that can cost the person something at
// its vendor (a new cloud project, a build that uses credits) is left out, so money.mjs holds it for its
// connection's owner. Gamma's are in: its card says what they use and always asks first. A new gallery card's
// lookups go here (scripts/money-names.test.mjs fails until they do).
import { GALLERY, NATIVE_CARDS, OWN_ADDRESS_CARDS, canonicalAddress, cardFor } from '../common/gallery.mjs'

const TOOLS = {
  huggingface: {
    lookup: 'hf_whoami hub_repo_details hf_fs',
  },
  github: {
    lookup: `
      get_gist get_file_contents issue_read search_issues github_support_docs_search get_repository_tree list_gists list_issue_types list_issue_fields
      issue_dependency_read find_duplicate actions_list actions_get get_job_logs get_code_quality_finding list_code_quality_findings
      get_code_scanning_alert list_code_scanning_alerts get_me get_team_members get_teams get_dependabot_alert list_dependabot_alerts get_discussion
      get_discussion_comments list_discussion_categories list_discussions custom_properties_read repository_ruleset_read get_label list_issues
      get_notification_details list_notifications search_orgs projects_get projects_list list_pull_requests pull_request_read search_pull_requests
      get_commit get_latest_release get_release_by_tag get_tag list_branches list_commits list_releases list_repository_collaborators list_tags
      search_code search_commits search_repositories get_secret_scanning_alert list_secret_scanning_alerts get_global_security_advisory
      list_global_security_advisories list_org_repository_security_advisories list_repository_security_advisories list_starred_repositories
      search_users get_copilot_space list_copilot_spaces
    `,
    change: `
      issue_write create_issue add_issue_comment update_issue_comment sub_issue_write issue_dependency_write label_write projects_write
      create_pull_request update_pull_request update_pull_request_branch pull_request_review_write add_comment_to_pending_review
      add_reply_to_pull_request_comment discussion_comment_write create_gist update_gist create_branch push_files create_or_update_file delete_file
      merge_pull_request star_repository unstar_repository fork_repository dismiss_notification mark_all_notifications_read
      manage_notification_subscription manage_repository_notification_subscription
    `,
  },
  linear: {
    lookup: `
      list_issues get_issue list_my_issues list_issue_statuses get_issue_status list_issue_labels list_projects get_project list_project_labels
      list_teams get_team list_users get_user list_cycles list_comments list_documents get_document list_milestones get_milestone list_initiatives
      get_initiative list_customers get_attachment get_status_updates search_documentation search_issues
    `,
    change: `
      create_issue update_issue save_issue create_comment save_comment create_project save_project create_document update_document save_customer
      save_milestone
    `,
  },
  deepwiki: {
    lookup: 'ask_wiki_question read_wiki_contents read_wiki_structure ask_question',
  },
  context7: {
    lookup: 'resolve-library-id query-docs get-library-docs',
  },
  wolfram: {
    lookup: 'WolframAlpha WolframContext',
  },
  firecrawl: {
    lookup: 'firecrawl_scrape firecrawl_search firecrawl_parse',
  },
  exa: {
    lookup: 'web_search_exa web_fetch_exa',
  },
  notion: {
    lookup: 'notion-fetch fetch notion-search search notion-get-teams get-teams',
    change: `
      notion-create-pages create-pages notion-update-page update-page notion-move-pages notion-duplicate-page notion-create-comment create-comment
      notion-create-database notion-update-data-source
    `,
  },
  atlassian: {
    lookup: `
      atlassianUserInfo getAccessibleAtlassianResources getContentFormatGuide getArtifact listArtifacts getJiraIssue listJiraProjects
      listJiraProjectIssueTypesMetadata getJiraIssueTypeMetaWithFields listJiraIssueTransitions listJiraIssueLinkTypes listJiraIssueRemoteIssueLinks
      listJiraIssueWorklogs lookupJiraAccountId listJiraIssueAssignableUsers listJiraIssueComments listJiraIssueChangelogs getJiraCurrentUser
      getJiraUser listJiraStatuses listJiraProjectComponents getJiraProjectVersions getJiraProjectVersionRelatedWork listJiraBoards getJiraBoardConfig
      getJiraBoardIssueData getJiraBoardSprintData listJiraBoardSprints listJiraFilters listJiraDashboards getJiraEntityProperty
      downloadJiraIssueAttachment searchJiraIssuesUsingJql getJiraWorkflows getJiraScreen getConfluenceContent listConfluenceContent
      listConfluenceSpaces getConfluenceSpace getConfluenceSpaceInstructions getConfluencePersonalSpace listConfluenceComments getConfluenceComment
      getConfluenceContentSuggestions getConfluenceContentLabels listConfluenceAvailableContentStatuses listConfluenceContentVersions
      getConfluenceContentVersion diffConfluenceContentVersions listConfluenceAttachments getConfluenceAttachment downloadConfluenceAttachment
      getConfluenceContentPermissions getConfluenceContentRestrictionState getConfluencePublicLinkStatus getConfluenceReactions getConfluenceTask
      listConfluenceTasks listConfluenceTemplates getConfluenceTemplate getConfluenceMauiApp getConfluenceApproval getConfluenceContentAnalytics
      searchConfluence getJsmRequestResolverPlans searchJsmRequests getJsmOpsAlerts getJsmOpsScheduleInfo getJsmOpsTeamInfo getJsmRequest
      getJsmRequestActionMetadata getJsmRequestCreationOptions getJsmRequestTypeFields getJsmAgentAvailability listBitbucketWorkspaces
      getBitbucketWorkspace listBitbucketRepositories getBitbucketRepository getBitbucketRepoDefaultReviewers getBitbucketRepoFileContent
      getBitbucketRepoBranch getBitbucketRepoCommit listBitbucketRepoCommitReports getBitbucketRepoCommitReport
      getBitbucketRepoCommitReportAnnotations listBitbucketRepoPullRequests getBitbucketRepoPullRequest getBitbucketRepoPullRequestDiff
      listBitbucketRepoPullRequestComments listBitbucketRepoPullRequestTasks listBitbucketRepoPipelines getBitbucketRepoPipeline
      listBitbucketRepoPipelineSteps getBitbucketRepoPipelineStep getBitbucketRepoPipelineStepLog listBitbucketRepoDeployments
      getBitbucketRepoDeployment listBitbucketRepoEnvironments getBitbucketRepoEnvironment listBitbucketWorkspaceProjects listBitbucketRepoCommits
      listBitbucketRepoCommitPullRequests listBitbucketWorkspacePullRequests listMyBitbucketPullRequests listBitbucketRepoPipelineStepTestCases
      getTeamworkGraphContext getTeamworkGraphObject getPeopleInfo getWorkPortfolio getWorkActivity getPullRequests getCollaborators searchCode
      getCodeFile listCodeDirectory getCodeSymbol diffCodeSymbols getAssetsObject getAssetsObjectsById getAssetsObjectSchema getAssetsObjectType
      getAssetsServiceObjectsById listAssetsObjectSchemas listAssetsObjectTypeAttributes queryAssetsObjects queryAssetsObjectSchemaAttributes
      queryAssetsObjectsUsingAql queryAssetsObjectTypes queryAssetsReferenceTypes searchAssetsObjects getLoomObjectsContent listLoomObjects
      listLoomObjectFolders searchGoals getGoal getGoalUpdate getGoalTypes searchGoalMetrics searchGoalCustomFieldDefinitions searchProjects
      getProject getProjectUpdate searchProjectCustomFieldDefinitions searchTeams getTeam searchFocusAreas getFocusArea getFocusAreaTypes
      getFocusAreaStatuses getFocusAreaCustomFields getAsk getAskConfiguration searchAsks getTalentUser getTalentFields searchTalentPositions
      getTalentPosition getTalentPositionsByEntity getTalentGroupMetrics searchTalentSkillTaxonomy getCapacityPlanAllocations
      searchCapacityPlanNonProjectWork getJiraAlignTerminology getJiraAlignItem getJiraAlignAcceptanceCriteria getJiraAlignBenefitsAndApprovers
      listJiraAlignItems searchInsightsResources getInsightsResource getInsightsResourceLineage searchConfluenceUsingCql search
    `,
    change: `
      createJiraIssue editJiraIssue addCommentToJiraIssue addOrEditJiraIssueComment addOrEditJiraIssueWorklog transitionJiraIssue createJiraIssueLink
      createConfluencePage updateConfluencePage createConfluenceContent updateConfluenceContent createConfluenceComment updateConfluenceComment
    `,
    tool: 'executeRead',
  },
  sentry: {
    lookup: `
      analyze_issue_with_seer find_alert_rules find_dashboards find_dropped_events find_dsns find_metric_monitors find_monitors find_organizations
      find_project_members find_projects find_related_issues find_releases find_teams find_uptime_monitors get_agent_conversation_details
      get_ai_conversation_details get_alert_options get_alert_rule get_dashboard_details get_doc get_event_attachment get_event_stacktrace
      get_explore_saved_query get_issue_activity get_issue_breadcrumbs get_issue_details get_issue_tag_values get_issue_user_reports
      get_latest_base_snapshot get_metric_monitor_details get_monitor_details get_profile get_profile_details get_release_details get_replay_details
      get_sentry_mcp_info get_sentry_resource get_snapshot get_snapshot_image get_span_details get_trace_details get_uptime_monitor_details
      search_agent_conversations search_agent_names search_ai_conversations search_attributes search_docs search_errors search_events
      search_issue_events search_issues search_logs search_metrics search_profiles search_replays search_traces whoami
    `,
    change: 'update_issue add_issue_note link_issue unlink_issue',
  },
  microsoft365: {
    lookup: 'ask fetch',
  },
  gmail: {
    lookup: 'list_drafts get_draft get_thread get_message search_threads list_labels list_filters',
    change: `
      create_draft update_draft send_message reply forward label_thread unlabel_thread label_message unlabel_message update_message_labels
      trash_thread untrash_thread trash_message untrash_message create_label update_label
    `,
  },
  googlecalendar: {
    lookup: 'list_events get_event list_calendars suggest_time search_events',
    change: 'create_event update_event delete_event respond_to_event',
  },
  googledocs: {
    lookup: 'read_doc',
    change: 'update_doc',
  },
  googlesheets: {
    lookup: 'get_values get_spreadsheet',
    change: `
      update_spreadsheet update_values update_formulas insert_dimension copy_sheet_to_another_spreadsheet batch_clear_values append_values
    `,
  },
  googlechat: {
    lookup: 'list_messages search_messages search_conversations list_memberships get_notification_settings',
    change: 'send_message create_conversation add_reaction mark_as_read mark_as_unread',
  },
  miroboard: {
    lookup: `
      canvas_read_as_svg canvas_search canvas_get_canvas_composer_skill canvas_load_format_skill board_search_boards content_search board_show
      board_get_space content_item_list_roles space_list space_list_boards space_list_children blog_post_list table_get_latest_update_history
      comment_list_comments image_get_data image_get_url user_who_am_i user_search_organization_users get_brand_context board_list_items
      context_get_board_docs board_search
    `,
    change: `
      board_create canvas_create_from_svg canvas_update_from_svg comment_create comment_reply comment_resolve section_create blog_post_create
      blog_post_update image_create
    `,
  },
  replit: {
    lookup: 'list_apps get_apps',
  },
  lovable: {
    lookup: `
      get_me list_workspaces get_workspace get_workspace_credit_usage list_projects get_project list_template_projects list_design_systems get_message
      list_open_questions list_messages list_drafts get_draft get_workspace_knowledge get_project_knowledge list_workspace_skills get_workspace_skill
      get_diff list_source_code_files read_source_code_file grep_source_code_files list_edits list_project_documents get_project_document
      get_database_status list_connectors list_custom_connectors get_project_analytics get_project_analytics_trend
    `,
    sql: 'query_database',
  },
  granola: {
    lookup: `
      search_meetings search_transcripts get_meetings get_meeting_transcript get_meeting_attachment list_meeting_folders list_templates list_meetings
      query_granola_meetings get_agent_brief get_account_info
    `,
    change: 'create_folder add_note_to_folder update_meeting_title update_private_notes update_summary',
  },
  asana: {
    lookup: `
      search_objects get_task get_task_stories get_tasks get_my_tasks get_notifications search_tasks get_project get_projects get_portfolio
      get_portfolios get_items_for_portfolio get_status_overview get_attachments get_user get_me get_users get_teams get_agent get_workspace_agents
      get_table get_tables get_record get_records search_records search_tasks_preview asana_get_my_tasks get_goals asana_get_goals asana_search_tasks
      asana_typeahead_search asana_get_me asana_get_projects list_projects
    `,
    change: `
      create_task create_tasks asana_create_task create_task_from_template create_task_story asana_create_task_story add_comment add_record_comment
      update_task update_tasks delete_task create_project update_project create_project_status_update create_records update_records
    `,
  },
  monday: {
    lookup: 'get_board_items_page get_board_items_by_name get_board_info search list_workspaces get_workspaces',
    change: 'create_item create_update change_item_column_values move_item_to_group',
  },
  clickup: {
    lookup: `
      clickup_get_task clickup_filter_tasks clickup_get_custom_fields clickup_get_current_time_entry clickup_get_time_entries
      clickup_get_task_time_in_status clickup_get_bulk_tasks_time_in_status clickup_download_task_attachment clickup_get_task_comments
      clickup_get_threaded_comments clickup_list_document_pages clickup_get_document_pages clickup_list_document_page_attachments
      clickup_download_document_page_attachment clickup_get_chat_channels clickup_get_chat_channel_messages clickup_get_chat_message_replies
      clickup_get_list clickup_get_folder clickup_search_reminders clickup_get_workspace_hierarchy clickup_get_workspace_members
      clickup_find_member_by_name clickup_resolve_assignees clickup_get_user clickup_search clickup_get_brain_response clickup_get_brain_controls
      clickup_get_brain_upload_part clickup_get_brain_upload clickup_get_operators clickup_get_schema search get_workspace_hierarchy
    `,
    change: `
      clickup_create_task create_task clickup_update_task clickup_delete_task clickup_move_task clickup_create_task_comment clickup_create_comment
      clickup_create_document clickup_create_document_page clickup_update_document_page clickup_send_chat_message clickup_create_reminder
    `,
  },
  trello: {
    lookup: 'get_board_cards get_cards_by_list_id get_board list_boards get_boards get_my_boards',
    change: 'create_card add_card_to_list move_card update_card add_comment',
  },
  airtable: {
    lookup: `
      list_records search_records list_bases list_pages_for_base list_records_for_page get_record_for_page list_workspaces
    `,
    change: 'create_record create_records update_record update_records',
  },
  hubspot: {
    lookup: `
      search_crm_objects get_crm_objects search_owners search_properties hubspot-search-objects search_objects get_user_details
      hubspot-get-user-details
    `,
  },
  stripe: {
    lookup: `
      list_subscriptions list_invoices retrieve_balance list_disputes list_customers list_payment_intents stripe_api_search stripe_api_read
      stripe_api_details stripe_analytics stripe_implementation_planner stripe_directory_search get_stripe_account_info get_balance_summary
      search_stripe_documentation
    `,
  },
  posthog: {
    lookup: `
      generate-app-url tasks-artifacts-list tasks-comments-list tasks-comments-retrieve experiment-get-by-flag-key experiment-health-get
      experiment-results-get llma-skill-file-get llma-skill-get llma-skill-list insight-trust-check explain-chart get-llm-total-costs-for-project
      llma-parser-recipe-reference organizations-get projects-get event-definition-get feature-flag-get-definition-by-key debug-mcp-ui-apps
      external-data-sources-jobs external-data-sync-logs execute-sql read-data-schema workflows-blast-radius insight-query query-run
      feature-flag-get-all feature-flags-list experiment-get-all experiments-list list-errors error-tracking-issues-list dashboards-get-all
      dashboards-list
    `,
  },
  jina: {
    lookup: `
      primer guess_datetime_url capture_screenshot_url read_url search_web search_arxiv search_ssrn search_jina_blog search_images sort_by_relevance
      deduplicate_strings decide security_check extract_pdf
    `,
  },
  parallel: {
    lookup: 'web_search web_fetch web_decisions find_verticals search_vertical image_search',
  },
  gitlab: {
    lookup: `
      get_mcp_server_version get_project get_user get_group list_groups list_projects list_project_members list_todos list_user_events list_milestones
      search search_labels semantic_search get_pages_content get_merge_request list_merge_requests get_merge_request_commits get_merge_request_diffs
      get_merge_request_pipelines get_merge_request_conflicts get_merge_request_notes get_work_item get_workitem_notes get_work_item_types
      get_saved_view_work_items list_work_item_saved_views list_work_items get_issue list_branches get_repository_file list_repository_tree get_commit
      list_commits list_releases list_tags get_pipeline get_pipeline_jobs get_job get_artifact_file list_pipelines list_pipeline_schedules
      list_environments get_environment list_deployments get_deployment validate_ci_file list_duo_agents_and_flows list_duo_sessions get_duo_session
      list_project_memories get_project_memory list_wiki_pages list_wiki_page_versions get_wiki_page list_vulnerabilities get_vulnerability
      query_graph get_orbit_context list_observability_fields get_observability_aggregates gitlab_search
    `,
    change: `
      create_issue create_note create_workitem_note create_merge_request save_note save_todo save_work_item save_merge_request
      save_merge_request_review link_work_items add_branch add_commit
    `,
  },
  vercel: {
    lookup: `
      list_deployments get_deployment get_runtime_logs get_runtime_errors list_projects get_project list_teams search_documentation
      web_fetch_vercel_url get_deployment_build_logs search_vercel_documentation
    `,
  },
  netlify: {
    lookup: `
      get-projects netlify-project-services-reader netlify-coding-rules netlify-user-services-reader netlify-deploy-services-reader
      netlify-team-services-reader netlify-extension-services-reader
    `,
  },
  supabase: {
    lookup: `
      list_tables list_extensions list_migrations query_logs get_issues get_advisors get_project_url get_publishable_keys list_edge_functions
      get_edge_function list_projects get_project list_organizations get_organization get_cost search_docs list_branches list_storage_buckets
      get_storage_config list_notebooks get_notebook get_logs
    `,
    sql: 'execute_sql',
  },
  neon: {
    lookup: `
      get_database_tables describe_table_schema describe_branch list_slow_queries inspect_database compare_database_schema list_postgres_roles
      get_postgres_role list_organizations get_neon_auth_config search_docs get_doc search_api list_incidents query_logs list_projects
      describe_project list_branch_computes list_project_members list_project_permissions count_projects get_project_consumption
      get_branch_consumption list_regions get_organization_spending_limit list_branches list_credentials list_postgres_endpoints get_postgres_endpoint
      list_snapshots get_snapshot_schedule get_auth list_auth_oauth_providers get_auth_oauth_server list_auth_oauth_clients get_auth_oauth_client
      list_auth_trusted_domains get_data_api query_loki_logs list_log_fields list_log_field_values list_functions get_function
      list_functions_custom_domains list_triggers get_trigger list_storage_buckets list_storage_objects get_storage get_realtime
    `,
    sql: 'run_sql run_sql_transaction explain_sql_statement',
  },
  cloudflare: {
    lookup: 'docs search',
  },
  digitalocean: {
    lookup: 'find_tools retrieve_schema docs-search docs-get-quickstart docs-troubleshoot docs-get-related',
    tool: 'invoke_tool',
  },
  ovhcloud: {
    lookup: 'list_projects list_instances',
  },
  vultr: {
    lookup: 'list_instances list-instances',
  },
  datadog: {
    lookup: `
      search_datadog_incidents search_incidents search_datadog_monitors search_monitors search_datadog_logs search_logs search_datadog_dashboards
      list_dashboards
    `,
  },
  pagerduty: {
    lookup: `
      get_alert_from_incident get_alert_grouping_setting get_business_service_dependencies get_change_event get_escalation_policy
      get_event_orchestration get_event_orchestration_global get_event_orchestration_router get_event_orchestration_service get_extension_schema
      get_incident get_incident_metrics_all get_incident_metrics_by_service get_incident_metrics_by_team get_incident_workflow get_log_entry
      get_outlier_incident get_past_incidents get_related_incidents get_responder_load_metrics get_responder_metrics get_schedule get_service
      get_status_page_post get_team get_technical_service_dependencies get_user_data get_webhook_subscription list_alert_grouping_settings
      list_alerts_from_incident list_business_services list_change_events list_escalation_policies list_event_orchestrations list_extension_schemas
      list_incident_change_events list_incident_notes list_incident_workflows list_incidents list_log_entries list_oncalls list_priorities
      list_schedule_users list_schedules list_service_change_events list_services list_status_page_impacts list_status_page_post_updates
      list_status_page_severities list_status_page_statuses list_status_pages list_team_members list_teams list_users list_webhook_subscriptions
      get_current_user
    `,
  },
  postman: {
    lookup: `
      getAllComponents getAllCustomFunctions getAllGovernanceGroups getAllRulesets getAllSpecs getAllWorkspaceRoles getAnalyticsData
      getAnalyticsMetadata getApiCatalogDiscoveryService getApiCatalogDiscoveryServices getApiCatalogService getApiCatalogServiceCiRuns
      getApiCatalogServiceEndpoints getApiCatalogServiceMonitorRuns getApiCatalogServiceSpecificationLints getApiCatalogServices
      getApiCatalogSystemEnvironment getApiCatalogSystemEnvironmentAssociations getApiCatalogSystemEnvironments getApiDiscoveryInstructions
      getAsyncSpecTaskStatus getAuditLogEventActions getAuditLogs getAuthenticatedUser getCodeGenerationInstructions getCollection
      getCollectionComments getCollectionContext getCollectionFolder getCollectionForks getCollectionMap getCollectionPullRequests
      getCollectionRequest getCollectionResponse getCollectionRoles getCollectionTags getCollectionUpdatesTasks getCollections
      getCollectionsForkedByUser getComponent getComponentDraft getComponentVersion getComponentVersions getContextGraphAsk getCustomFunction
      getDetectedSecretsLocations getDuplicateCollectionTaskStatus getEnabledTools getEnvironment getEnvironmentContext getEnvironmentForks
      getEnvironments getFolderComments getFolderContext getGeneratedCollectionSpecs getGovernanceGroupAssignments getGovernanceGroupWorkspaces
      getGroup getGroups getInstalledApiMaintenanceInstructions getMock getMockServerResponse getMockServerResponses getMocks getMonitor
      getMonitorRunResults getMonitors getPackage getPackages getPostmanContextOverview getPullRequest getRequestCodeContext getRequestComments
      getRequestContext getResponseComments getResponseContext getRuleset getRulesetAssignments getSdk getSdkGitConnection
      getSdkGitConnectionPullRequests getSdkGitConnections getSdks getSecretTypes getSourceCollectionStatus getSpec getSpecCollections
      getSpecDefinition getSpecFile getSpecFiles getSpecVersionTag getSpecVersionTags getStatusOfAnAsyncApiTask getTaggedEntities getTeam
      getTeamAccessRequests getTeamSettings getTeamUser getTeamUsers getTeams getWorkspace getWorkspaceActivityFeed getWorkspaceContext
      getWorkspaceEnvironmentsContext getWorkspaceGlobalVariables getWorkspaceRoles getWorkspaceTags getWorkspaceUpdate getWorkspaceUpdates
      getWorkspaces getWorkspacesContext listMonitorExecutions listPrivateNetworkAddRequests listPrivateNetworkWorkspaces listRunsForExecution
      searchLearningCenter searchPostmanElements searchPostmanElementsInPrivateNetwork searchPostmanElementsInPublicNetwork
    `,
  },
  v0: {
    lookup: 'findChats getChats listChats',
  },
  lucid: {
    lookup: 'search_documents searchDocuments',
  },
  whimsical: {
    lookup: 'search search_files',
  },
  webflow: {
    lookup: 'collections_list collections_items_list_items sites_list',
  },
  gamma: {
    lookup: `
      read_gamma get_themes get_folders get_edit_status get_gammas search_gammas search_templates get_generation_status get_image_generation_status
      get_export_status get_gamma_outline
    `,
    change: `
      generate generate_multi_page_gamma generate_from_template generate_image edit_gamma duplicate_gamma move_gamma rename_gamma export_gamma
      create_folder
    `,
  },
  wix: {
    lookup: `
      ListWixSites list_sites SearchWixWDSDocumentation SearchWixRESTDocumentation SearchWixSDKDocumentation SearchWixHeadlessDocumentation
      SearchBuildAppsDocumentation ReadFullDocsArticle ReadFullDocsMethodSchema
    `,
    api: 'CallWixSiteAPI', host: 'www.wixapis.com',
  },
  dropbox: {
    lookup: 'search search_files list_folder',
  },
  dropboxdash: {
    lookup: 'search dash_search',
  },
  box: {
    lookup: 'search_files_keyword search_files search',
  },
  zoom: {
    lookup: 'search_meetings get_meeting_assets get_recording_resource get_recording_transcript recordings_list list_my_notes agentic_search_ask',
  },
  calendly: {
    lookup: 'list_scheduled_events list_events',
  },
  todoist: {
    lookup: `
      find-tasks-by-date find-tasks find-projects analyze-project-health fetch-object fetch find-activity find-comments find-completed-tasks
      find-filters find-folders find-labels find-project-collaborators find-reminders find-sections find-templates get-overview get-productivity-stats
      get-project-activity-stats get-project-health get-user-status get-workspace-insights list-workspaces search user-info view-attachment
    `,
    change: `
      add-tasks add-projects add-sections add-comments add-labels add-reminders update-tasks update-projects update-sections update-comments
      complete-tasks uncomplete-tasks reschedule-tasks reorder-objects
    `,
  },
  typeform: {
    lookup: 'retrieve_responses list_responses list_forms retrieve_forms',
  },
  attio: {
    lookup: `
      list-objects search-records list-records get-records-by-ids list-attribute-definitions list-activities list-activity-attribute-definitions
      list-activity-records list-lists list-list-attribute-definitions list-records-in-list list-views get-view list-comments list-comment-replies
      search-notes-by-metadata semantic-search-notes get-note-body list-tasks search-meetings search-call-recordings-by-metadata
      semantic-search-call-recordings get-call-recording search-emails-by-metadata semantic-search-emails get-email-content list-workspace-members
      list-workspace-teams search_records list_records
    `,
    change: `
      create-record update-record upsert-record create-note update-note create-task update-task create-comment add-record-to-list
      update-list-entry-by-id update-list-entry-by-record-id
    `,
    sql: 'query-particle-sql',
  },
  pipedrive: {
    lookup: 'search_deals list_deals get_deals',
  },
  paypal: {
    lookup: `
      list_invoices list_disputes list_transactions get_invoice search_invoicing get_recurring_series get_order get_refund get_dispute
      get_shipment_tracking list_products show_product_details list_subscription_plans show_subscription_plan_details show_subscription_details
      get_merchant_insights
    `,
  },
  microsoftlearn: {
    lookup: 'microsoft_docs_search microsoft_docs_fetch microsoft_code_sample_search',
  },
  cloudflaredocs: {
    lookup: 'search_cloudflare_documentation migrate_pages_to_workers_guide',
  },
  googledrive: {
    lookup: 'list_slate_files read_drive_file',
    change: 'save_slate_to_drive',
  },
  slack: {
    lookup: 'read_thread read_channel search_messages list_channels',
    change: 'post_message add_reaction',
  },
}

const KINDS = ['lookup', 'change', 'sql', 'tool', 'api']
/** { integration: Map(tool name -> { kind, host? }) } */
export const KNOWN_TOOLS = Object.freeze(Object.fromEntries(Object.entries(TOOLS).map(([id, row]) => [id, new Map(KINDS.flatMap((kind) => (row[kind] || '').split(/\s+/).filter(Boolean).map((name) => [name, { kind, ...(kind === 'api' && { host: row.host }) }])))])))

const CARDS = [...GALLERY, ...NATIVE_CARDS, ...OWN_ADDRESS_CARDS]
const seen = new Map()
/** The integration of our gallery an address is, or null: its exact address, never a look-alike. */
export function integrationAt(address) {
  const canonical = canonicalAddress(address)
  if (!canonical) return null
  if (!seen.has(canonical)) {
    if (seen.size >= 500) seen.clear()
    seen.set(canonical, cardFor(canonical, CARDS)?.id || null)
  }
  return seen.get(canonical)
}

/** What a tool at an address is known to be ({ kind, host? }), or null. */
export const knownTool = (address, name) => KNOWN_TOOLS[integrationAt(address)]?.get(name) || null
