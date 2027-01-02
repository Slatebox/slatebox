// What happens to each collection's rows when a person disconnects an app (web/app/server/connections/forget.mjs):
// the decision scripts/forget-app-decisions.test.mjs holds every collection the code names to.
//
// Adding a collection? If a row of it exists because an app asked (it keeps principal.tokenId, or a word that comes from
// it), give it a step in forget.mjs (enterprise code: enterprise/server/forget-app.mjs) and add it to FORGOTTEN. If it
// must outlive the connection, say why in STAYS. If it never holds a connection's id, add it to HOLDS_NONE.

/** Removed, or, where somebody else needs the row, left without the app's id and name. */
export const FORGOTTEN = Object.freeze([
  'agentPresence', 'agentSlateControls', 'agentSuggestions', 'agentTasks', 'apiIdempotencyRecords', 'courseDrafts',
  'courseResources', 'execConfirmations', 'execRuns', 'exportFiles', 'mcpSlateViews', 'oauthRefreshFamily',
  'oauthRequests', 'pendingChatCards', 'placeHandoffs', 'projectReorgs', 'recipeInstances', 'slateEmailInvites',
  'slateEvents', 'slateOperationRuns',
])

/** Holds a connection's id, or something it did, and stays: the reason. */
export const STAYS = Object.freeze({
  slateApiTokens: 'the connection itself: that this app was connected, and when it ended. Goes with the account',
  endedConnections: 'the queue of what is still to forget; each row goes when it is done',
  oauthCodes: 'a sign-in code, gone within minutes; names a client and a person',
  auditEvents: 'a team\'s activity log is the team\'s record: each entry stays 365 days',
  auditEditWindows: 'the activity log\'s open edit windows, gone within minutes',
  apiRateWindows: 'counts of calls per minute, gone within minutes',
  execLocks: 'one lock per running script, gone within minutes',
  relaySeats: 'an open live seat: it is over when the connection is, and goes by its own minutes',
  aiControlAudit: 'an administrator\'s record of model settings changed on this server, 400 days',
  aiPrompts: 'an administrator\'s own settings, with who changed them',
  aiPromptVersions: 'an administrator\'s own settings, with who changed them',
  learnEvidenceReports: 'a signed report a team made for its compliance records',
  agentClientDays: 'counts per day and app name, no person and no connection',
  agentFirstActions: 'one row per account, no connection id: has a setting for an end date (connections/end-dates.mjs)',
  agentShareOffers: 'one row per account and day, no connection id; gone after days',
  growthAgentSlates: 'counts of slates made by agents, no connection id',
  comments: 'the person\'s own words, whoever typed them',
  slates: 'the person\'s own work; a note made by an agent keeps its mark',
  slatePresentations: 'the person\'s own work',
  slateIdeas: 'the person\'s own work',
  slateVotes: 'the person\'s own work',
  libraryItems: 'what the person published',
  sharedLinks: 'the person\'s own link to a view of their slate; says which program made it, no connection id',
  boardChanges: 'who changed what on a slate\'s boards: for an agent its account and which program, no connection id; goes by its own date',
  boardsAway: 'a board somebody took off a slate, kept a while for Undo: the person\'s own work as it stood and who took it off, no connection id',
  personalFacts: 'what the person keeps about themselves; they remove each one in Profile',
})

/** Rows of these never hold a connection's id. */
export const HOLDS_NONE = Object.freeze(`
  accountConfirmations accountLeftovers agentPresenceKeys agentRunDays aiAgents aiAudit aiBindingVersions aiBindings aiChoices
  aiContent aiControlState aiModels aiProviders aiSurfacesStatus apiLinks approvalRequests archivedSlates
  attestationKeys audit auditChains auditCheckpoints auditExports auditLeases cachedImages canvaAccounts claims cloudAccounts
  classroomImports classroomLinks classroomPosts collaboration collaborators connectCounters
  connectGrants connectHandoffs connectInstalls connectOAuthStates connectPendingRevokes connectSeen connectSignins
  connectState connectorCloudCatalog connectorOAuthApps courseRatings courseReports courseSuggestions
  creativeSlateStates credentialKeys credentialStatusLists credentialStatusSlots deletedSlates drawnQuestions educationDomains
  educationReviews educationVerifications enterpriseLicenseCounters enterpriseLicenses evidenceAccounts
  evidenceDeliveries featuredSlates feedback feedbackShots githubAppFlows githubAppSettings githubDeliveries
  githubInstallations googleDocLinks googleSlateFiles growthDays growthEvents growthPeople growthSignups
  growthTogether growthVisibility guestViews huddleCalls iconCreditLegends iconPacks infographicHeroUses
  infographicPlans infraK8sConnections infraK8sInstallCodes infraK8sSnapshots installHostnames installPings
  installRegistrations installStats instanceIdentity integrationSlateSettings integrations issuedCredentials
  joinedSlateHistory joinedSlateRows learnAssignmentMail learnAssignments learnAttempts learnBuild learnCertificates
  learnCoursePacks learnEnrollments learnEvidenceSchedules learnInFlight learnKeys learnMailOptOuts learnMovedResults learnProgress
  learnReminders learnResponses learnSessions learnTeamRules leftAsks libraryCounters libraryEvents libraryVersions
  linearAccounts linearDeliveries liveLedger liveListening liveNotes liveReceipts liveRoster liveSeats liveSessions
  liveTickets liveTranscripts liveUsage liveZoomCodes liveZoomEvents liveZoomLinks liveZoomStreams loginLinks
  ltiClasses ltiGradeLinks ltiLaunches ltiNonces ltiPlatforms ltiRegistrationLinks ltiTickets ltiToolKeys mcpClients
  mcpConnections mcpCredentials mcpOutsideActions mcpSignins messages meterEvents meterHolds meterTotals microsoftAccounts
  miroAccounts nativePresentationStates nounProjectResults nounProjectResultsMetaData oauthClients oauthDeviceCounters
  oauthDeviceGrants oauthIntegrations orgPreferences organizationSettings organizations outboundMail outboundMailEvents outboundMailViews passkeyChallenges passkeys
  permissions personalIdeas personBlocks personalSettings personalTiles personalizedTips placeHidden placeResumes pricingTiers projectAccess projectArrivals
  projectLiveRoles projectSlateChanges projectViewPrefs projects providerKeys recipeCards recipeDeliveries
  recipeGrants recipeHooks recipeInbox recipeInstalls recipeLedger recipeLive recipeMigrationBackups recipeMigrations
  recipeNotes recipeRuns recipeSettings relayServers repoMaps roomAsks roomKeys roomQuestions roomReactions
  roomResponses roomSeats roomTallies rooms rosterClasses rosterConnections rosterIdentities rosterLeases rosterRuns
  rosterTickets scimGroups scimTokens selfHostUpdateEvents selfhostFlows shapeGenerations shapes shareOfVoiceRuns
  signInConnects signInProviders siteReadCounts slackEvents slackReadGates slackWorkspaces slateAccess
  slateAttestations slateIdeaViews slateJoinNotices slateLinkSecrets slateLinkUnlocks slateLive
  slatePresentationConversations slateReportCases slateReportState slateReports slateSnapshots slateTrash slateVoteViews slateWalkthroughAudio slateWalkthroughs
  ssoConnections ssoDomainClaims ssoLeases ssoRequests ssoTickets startupLeases stripeEvents syncedCardBoards
  syncedCards systemSettings tags teamAddressAudit teamAddressBlocklist teamAddressCounters teamAddressFlags
  teamAddressLeases teamAddressTombstones teamAddresses teamExportKeys teamImportMap teamImports teamInvitations
  teamJoinRequests teamTransferTickets tipCampaignSettings tipFeatureCatalog togetherCards transcripts unicornFodder unlinkedSubscriptions uploadRemovals
  userPersonalities users vantaAccounts vantaDeliveries videoHelpGuideLikes videoHelpGuides voiceSessions voiceTickets
  walletLedger wallets workshopRooms
  chatFiles designPages designRuns drawingPlaces endedSessions files.chunks learnCertificateMoves linkPhotos ltiFirstLaunches
  openedSlateChanges photoLinkCounts photoLinks pictureAnswers rosterDeletedAccounts rosterKeptCourses
  sharedLinkVersions slatesOpened slateSoundParts slateSounds slateSoundTracks slateSoundUses teamRemovals
`.trim().split(/\s+/))
