// Every collection the code makes is accounted for when a slate is deleted for good: it is in the one list of what goes
// with the slate (trash/core.mjs purgeSelectors, which every way of deleting for good removes: deleted-slates/core.mjs
// removeParts), cleared by a hook told of the slate's id (removal-hooks.mjs slatesRemoved), or kept, for the reason given.
// A new collection fails here until it is put in one of them.
// Run: node --test scripts/slate-parts-inventory.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { purgeSelectors } from '../web/app/server/trash/core.mjs'
import { OWNED } from '../web/app/server/teams/unused-account.mjs'
import { BESIDE } from '../web/app/server/slates-opened/hidden.mjs'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { toSpec } from '../web/app/server/indexes/ensure.mjs'

const ROOT = new URL('../', import.meta.url).pathname
const DIRS = ['web/app/server', 'web/app/imports', 'enterprise/server', 'enterprise/common']

// Cleared by a hook told of the slate's id when it goes (agents/suggestions-removal.js → removal-hooks.mjs slatesRemoved).
const HOOKED = {
  'agents/suggestions.mjs removeSuggestionsOn': ['agentSuggestions', 'agentSlateControls'],
  'voting/meteor.js': ['slateVotes'],
  'photos/meteor.js (with the files of the photos nobody put on the slate)': ['photoLinks', 'linkPhotos'],
  'chat-files/meteor.js (with the sealed files; else gone within the day)': ['chatFiles'],
  'ideas/meteor.js': ['slateIdeas'],
  'the presentations made from it, whoever made them, with their pictures (deleted-slates/core.mjs removePresentations, methods/presentation-removal.js); a course\'s tour goes with its course': ['slatePresentations'],
  'slates-opened (recorded as it goes: deleted-slates/meteor.js onRecorded, trash/meteor.js onTrashed)': ['slatesOpened'],
  'learn/meteor.js': ['learnKeys', 'learnAttempts', 'learnSessions'],
  'team-export/moved-results-meteor.js': ['learnMovedResults'],
  'rooms/meteor.js (the room ends; its rows go by TTL)': ['rooms', 'roomAsks', 'roomSeats', 'roomResponses', 'roomTallies', 'roomQuestions', 'drawnQuestions'],
  'sound/meteor.js': ['slateSounds', 'slateSoundTracks', 'slateSoundParts'],
  'shared-links/meteor.js (a link says it is off for good; only its address stays)': ['sharedLinks'],
  'walkthroughs/meteor.js': ['slateWalkthroughs', 'slateWalkthroughAudio'],
  'attestations/meteor.js (content removed, the hash kept so a record can still be checked)': ['slateAttestations'],
  'enterprise/server/live/meteor.js': ['liveSessions', 'liveNotes', 'liveTranscripts', 'liveLedger', 'liveReceipts', 'liveRoster'],
}

// Kept when a slate goes, and why.
const KEPT = {
  'what a tab signed in through a deleted team\'s sign-on hears at its next sign-in: a token\'s hash and a sentence, gone after 30 days': ['endedSessions'],
  'Cloud campaign configuration, independent of any slate': ['tipCampaignSettings', 'tipFeatureCatalog'],
  'account email and tip history expires after 90 days or on account removal; links check ownership again': ['outboundMail', 'personalizedTips'],
  'archive access logs expire after 90 days, receipt replay tokens after an hour': ['outboundMailViews', 'outboundMailEvents'],
  'reports of slates, kept 12 months after the decision though the slate is gone, without its name and address (server/slate-reports sweep, slatesGone), and who a person blocked, until undone or an account goes (server/blocks); two rows for the day\'s limits, with who closed a slate today': ['slateReports', 'slateReportCases', 'slateReportState', 'personBlocks'],
  'the slate itself, its trash row and the record of its deletion': ['slates', 'slateTrash', 'deletedSlates'],
  'metering and billing records: what was spent stays, the slate id only says where': ['huddleCalls', 'voiceSessions', 'meterEvents', 'meterTotals', 'stripeEvents', 'walletLedger', 'wallets', 'pricingTiers', 'unlinkedSubscriptions'],
  'what a request to the agent holds until it is settled (metering/hold-leases.mjs, when-made.mjs): amounts only, no slate id and no content': ['meterHolds'],
  'ids and counts only, no content: they expire or mean nothing without the slate': ['infographicHeroUses', 'syncedCardBoards', 'agentShareOffers', 'growthTogether', 'growthAgentSlates', 'togetherCards', 'slateJoinNotices'],
  'a deleted account\'s id and the names of its parts still to go, no slate in it; gone once they are (account-data/leftovers.mjs)': ['accountLeftovers'],
  'who was removed from a team and the ids of what was handed over, no name or title: 30 days, then gone by its TTL (teams/removals.mjs)': ['teamRemovals'],
  'a move of a class account\'s certificates to its holder\'s own account: two account ids, no slate; gone with either account (learn/certificate-move.mjs)': ['learnCertificateMoves'],
  'gone within minutes or days by their TTL': ['photoLinkCounts', 'drawingPlaces', 'agentPresence', 'slateLive', 'slateSoundUses', 'slateEmailInvites', 'mcpSlateViews', 'exportFiles', 'relaySeats', 'placeHandoffs', 'placeResumes', 'mcpOutsideActions', 'leftAsks'],
  'audit, telemetry and analytics: the slate id is kept on purpose, rows expire by their own rules': ['auditEvents', 'audit', 'auditChains', 'auditCheckpoints', 'auditExports', 'auditLeases', 'auditEditWindows', 'aiAudit', 'aiControlAudit', 'execRuns', 'execConfirmations', 'execLocks', 'growthEvents', 'growthDays', 'growthPeople', 'growthSignups', 'growthVisibility', 'agentRunDays', 'agentClientDays', 'agentFirstActions', 'shareOfVoiceRuns', 'feedback', 'feedbackShots', 'siteReadCounts'],
  'a person\'s own rows that may name a slate they saw: removed with the account (fix/account-leftovers-1221)': ['joinedSlateHistory', 'classroomPosts', 'courseDrafts', 'courseResources', 'personalFacts', 'personalIdeas', 'personalSettings', 'personalTiles', 'userPersonalities', 'providerKeys'],
  'the library and courses: a published copy is its own, made to outlive its source': ['libraryItems', 'libraryVersions', 'libraryEvents', 'libraryCounters', 'learnCoursePacks', 'learnCertificates', 'learnProgress', 'learnAssignments', 'learnAssignmentMail', 'learnBuild', 'courseSuggestions', 'learnEnrollments', 'learnResponses', 'courseRatings', 'courseReports', 'learnEvidenceReports', 'learnEvidenceSchedules', 'learnReminders', 'learnTeamRules', 'learnMailOptOuts'],
  'teams, projects and people: about a team or a person, not one slate': ['organizations', 'organizationSettings', 'orgPreferences', 'permissions', 'claims', 'teamAddresses', 'teamExportKeys', 'teamImports', 'teamImportMap', 'teamTransferTickets', 'teamInvitations', 'teamJoinRequests', 'projects', 'projectAccess', 'projectArrivals', 'projectReorgs', 'projectViewPrefs', 'users', 'tags'],
  'sign-in, tokens and single sign-on': ['accountConfirmations', 'signInConnects', 'signInProviders', 'loginLinks', 'passkeys', 'passkeyChallenges', 'apiLinks', 'slateApiTokens', 'endedConnections', 'oauthClients', 'oauthCodes', 'oauthRequests', 'oauthRefreshFamily', 'oauthDeviceGrants', 'oauthDeviceCounters', 'oauthIntegrations', 'ssoConnections', 'ssoDomainClaims', 'ssoLeases', 'ssoRequests', 'ssoTickets', 'scimTokens', 'scimGroups', 'apiIdempotencyRecords', 'apiRateWindows', 'voiceTickets', 'roomKeys', 'agentPresenceKeys'],
  'agent and model settings': ['aiProviders', 'aiModels', 'aiBindings', 'aiBindingVersions', 'aiAgents', 'aiPrompts', 'aiPromptVersions', 'aiControlState', 'aiChoices'],
  'integrations: accounts and sign-ins of a person or team (removed with them, integrations/account-removal.mjs)': ['integrations', 'mcpCredentials', 'mcpSignins', 'mcpClients', 'connectSignins', 'connectPendingRevokes', 'connectorCloudCatalog', 'connectorOAuthApps', 'connectHandoffs', 'connectState', 'placeHidden', 'slackWorkspaces', 'slackEvents', 'slackReadGates', 'linearAccounts', 'linearDeliveries', 'miroAccounts', 'cloudAccounts', 'canvaAccounts', 'microsoftAccounts', 'vantaAccounts', 'vantaDeliveries', 'evidenceAccounts', 'evidenceDeliveries', 'repoMaps', 'connectInstalls', 'connectGrants', 'connectOAuthStates', 'connectSeen', 'connectCounters', 'githubInstallations', 'githubDeliveries', 'githubAppSettings', 'githubAppFlows', 'infraK8sConnections', 'infraK8sInstallCodes', 'infraK8sSnapshots', 'liveZoomStreams', 'liveZoomLinks', 'liveZoomEvents', 'liveZoomCodes'],
  'credentials and keys': ['attestationKeys', 'credentialKeys', 'credentialStatusLists', 'credentialStatusSlots', 'issuedCredentials', 'enterpriseLicenses', 'enterpriseLicenseCounters'],
  'schools, Classroom and LTI': ['educationDomains', 'educationReviews', 'educationVerifications', 'classroomLinks', 'classroomImports', 'ltiPlatforms', 'ltiToolKeys', 'ltiNonces', 'ltiRegistrationLinks', 'ltiTickets', 'ltiClasses', 'ltiGradeLinks', 'ltiLaunches', 'ltiFirstLaunches', 'rosterClasses', 'rosterConnections', 'rosterDeletedAccounts', 'rosterIdentities', 'rosterKeptCourses', 'rosterLeases', 'rosterRuns', 'rosterTickets'],
  'the install and the servers': ['installHostnames', 'installPings', 'installRegistrations', 'installStats', 'instanceIdentity', 'selfhostFlows', 'startupLeases', 'systemSettings', 'relayServers', 'uploadRemovals', 'selfHostUpdateEvents'],
  'shared catalogs and look-ups': ['shapes', 'shapeGenerations', 'infographicPlans', 'cachedImages', 'iconPacks', 'nounProjectResults', 'nounProjectResultsMetaData', 'pictureAnswers', 'videoHelpGuides', 'videoHelpGuideLikes'],
  'recipes: an instance\'s, project\'s or owner\'s own rows (its notes on a slate go with the slate: recipeNotes)': ['recipeMigrationBackups', 'recipeMigrations', 'recipeInstances', 'recipeRuns', 'recipeGrants', 'recipeHooks', 'recipeDeliveries', 'recipeLedger', 'recipeInbox', 'recipeCards', 'recipeSettings', 'recipeInstalls'],
  'shown to a page only, never stored': ['openedSlateChanges', 'slateIdeaViews', 'slateVoteViews', 'joinedSlateRows', 'creativeSlateStates', 'nativePresentationStates', 'aiSurfacesStatus', 'liveSeats', 'roomReactions', 'learnInFlight', 'projectSlateChanges', 'projectLiveRoles', 'teamPeople'],
  'no longer written or read': ['featuredSlates', 'unicornFodder', 'archivedSlates', 'collaborators'],
  'Slatebox Live usage, per person': ['liveUsage', 'liveTickets'],
}

const files = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  if (name === 'node_modules' || name.startsWith('.')) return []
  return statSync(path).isDirectory() ? files(path) : /\.(m?js|jsx|ts)$/.test(name) && !/\.(test|spec)\./.test(name) ? [path] : []
})

// Calls that open a collection by a name only known when they run: each is a loop or a helper over names that are opened
// (and listed here) elsewhere.
const GENERIC = new Map([
  ['web/app/server/growth/meteor.js', 'raw(collection): the growth counters it is handed, each opened by name in that file'],
  ['web/app/server/indexes/ensure.mjs', 'collection(spec.collection): the index lists (server/indexes/*.mjs) name collections opened elsewhere'],
  ['web/app/server/indexes/meteor.js', 'the same, on the Meteor side'],
  ['web/app/server/connections/forget.mjs', 'collection(name): the names it is handed are literals in that file (scripts/forget-app-decisions.test.mjs holds the list)'],
  ['web/app/server/connections/end-dates.mjs', 'the same: four collections opened elsewhere'],
  ['web/app/server/slate-reports/files.mjs', 'collection(name): the slate\'s own documents, each named in purgeSelectors or in that file'],
  ['web/app/server/upload-removal.js', '.collection(n): FILE_KEY_COLLECTIONS, each opened by name elsewhere'],
  ['web/app/server/slates-opened/hidden.mjs', 'collection(name): BESIDE, what can be kept beside a slate, each opened by name elsewhere (only-opened.test.mjs names where)'],
  ['web/app/server/teams/own-team.mjs', 'collection(name): NAMED_THINGS, what a call\'s input can name, each opened by name elsewhere (account-data.test.mjs holds it to the register)'],
  ['web/app/server/teams/unused-account.mjs', 'collection(name): OWNED, what an account can own, each opened by name elsewhere (unused-account.test.mjs holds it to account-data/register.mjs)'],
  ['web/app/server/roster/join-accounts.mjs', 'collection(name): what comes along, each opened by name elsewhere (join-accounts.test.mjs holds it to account-data/register.mjs)'],
  ['web/app/server/classroom/outside-apps-meteor.js', 'findRow(name, …): the rows an action\'s input can name (enterprise/server/student-apps.mjs ROWS), each opened by name elsewhere'],
  ['web/app/server/common/fileStore.js', '\'files.chunks\': the parts of an uploaded file (GridFS), read one after the other; no part of a slate, they go with their file (upload-removal.js)'],
  ['enterprise/server/evidence/service.mjs', 'raw(method, …) there is an HTTP request, not a collection'],
])

/**
 * Every collection name the code opens: by a literal (new Mongo.Collection('x'), collection('x')), through a helper
 * defined as (name) => ….collection(name), or by a constant (X = 'x', or a key of an object of names). A call whose name
 * cannot be told fails here, unless it is one of GENERIC.
 */
function collectionsInCode() {
  const all = DIRS.flatMap((dir) => { try { return files(join(ROOT, dir)) } catch { return [] } }).map((path) => [path.slice(ROOT.length), readFileSync(path, 'utf8')])
  const helpers = new Set(['collection'])
  for (const [, text] of all) {
    for (const m of text.matchAll(/(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\(?\s*(\w+)\s*\)?\s*=>[^\n]*?\b(?:collection|\w+)\(\s*\2\s*\)/g)) if (/collection\(\s*\w+\s*\)/.test(m[0])) helpers.add(m[1])
    for (const m of text.matchAll(/function\s+(\w+)\s*\(\s*(\w+)\s*\)\s*\{[^}]{0,200}?collection\(\s*\2\s*\)/g)) helpers.add(m[1])
  }
  // a constant counts in the file that declares it, or in one that imports it from the file that exports it
  const declared = (text, exported) => {
    const consts = new Map()
    const lists = new Map()
    const lead = exported ? 'export\\s+const' : '(?:const|let|var)'
    for (const m of text.matchAll(new RegExp(`${lead}\\s+(\\w+)\\s*=\\s*'([A-Za-z][A-Za-z0-9_]*)'`, 'g'))) consts.set(m[1], m[2])
    // an object of names ({ key: 'name' }) or a list of them (['name', …], or [['name', field], …]: the first of each)
    for (const m of text.matchAll(new RegExp(`${lead}\\s+(\\w+)\\s*=\\s*(?:Object\\.freeze\\(\\s*)?\\{([^{}]*)\\}`, 'g'))) {
      const values = [...m[2].matchAll(/\w+\s*:\s*'([A-Za-z][A-Za-z0-9_]*)'/g)].map((k) => k[1])
      if (values.length) lists.set(m[1], values)
    }
    for (const m of text.matchAll(new RegExp(`${lead}\\s+(\\w+)\\s*=\\s*(?:Object\\.freeze\\(\\s*)?\\[([\\s\\S]*?)\\n?\\]\\)?\\s*(?:\\n|$)`, 'g'))) {
      const heads = [...m[2].matchAll(/\[\s*'([A-Za-z][A-Za-z0-9_]*)'/g)].map((k) => k[1])
      const values = heads.length ? heads : [...m[2].matchAll(/'([A-Za-z][A-Za-z0-9_]*)'/g)].map((k) => k[1])
      if (values.length && !lists.has(m[1])) lists.set(m[1], values)
    }
    const keyed = new Map()
    for (const m of text.matchAll(new RegExp(`${lead}\\s+(\\w+)\\s*=\\s*(?:Object\\.freeze\\(\\s*)?\\{([^{}]*)\\}`, 'g'))) {
      keyed.set(m[1], new Map([...m[2].matchAll(/(\w+)\s*:\s*'([A-Za-z][A-Za-z0-9_]*)'/g)].map((k) => [k[1], k[2]])))
    }
    return { consts, lists, keyed }
  }
  const byPath = new Map(all.map(([rel, text]) => [rel, declared(text, true)]))
  const resolve = (from, spec) => {
    if (!spec.startsWith('.')) return null
    const base = join(from, '..', spec).replace(/\\/g, '/')
    return ['', '.mjs', '.js', '/index.mjs', '/index.js'].map((end) => base.replace(/^\/+/, '') + end).find((one) => byPath.has(one)) || null
  }
  const made = new Set(['Meteor.users'])
  for (const [, text] of all) for (const m of text.matchAll(/\b(\w+)\s*=\s*new Mongo\.Collection\(/g)) made.add(m[1])
  const found = new Map()
  const unknown = []
  const call = new RegExp(`(?:new Mongo\\.Collection|(?<![\\w.])(?:${[...helpers].join('|')})|\\.collection)\\(\\s*([^)]{1,60}?)\\s*[,)]`, 'g')
  for (const [rel, text] of all) {
    const own = declared(text, false)
    const outside = new Map()
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g)) {
      const there = byPath.get(resolve(rel, m[2]))
      if (there) for (const one of m[1].split(',').map((x) => x.trim().split(/\s+as\s+/)).filter((x) => x[0])) outside.set(one[1] || one[0], { there, name: one[0] })
    }
    const from = (kind, id) => own[kind].get(id) ?? (outside.has(id) ? outside.get(id).there[kind].get(outside.get(id).name) : undefined)
    const constant = (id) => from('consts', id)
    const list = (id) => from('lists', id)
    const keyed = (id) => from('keyed', id)
    for (const m of text.matchAll(call)) {
      const arg = m[1].trim()
      // a Collection object handed to a helper (raw(Slates)): it is opened where it is made, by its name
      if (made.has(arg)) continue
      let names = null
      const literal = arg.match(/^['"`]([A-Za-z][A-Za-z0-9_]*)['"`]$/)
      if (literal) names = [literal[1]]
      else if (/^\w+$/.test(arg) && constant(arg)) names = [constant(arg)]
      else if (/^\w+\.\w+$/.test(arg)) { const [one, key] = arg.split('.'); const value = keyed(one)?.get(key); if (value) names = [value] }
      if (!names && /^\w+$/.test(arg)) {
        const line = text.slice(text.lastIndexOf('\n', m.index) + 1, text.indexOf('\n', m.index))
        // a comment that names the call
        if (/^\s*(\*|\/\/)/.test(line)) continue
        // a loop over a list of names: Object.values(X), Object.entries(X), for (… of X)
        const loops = [...line.matchAll(/Object\.(?:values|entries)\((\w+)\)|\bof\s+(\w+)\)|\b([A-Z][A-Z0-9_]+)\.map\(/g)].map((one) => one[1] || one[2] || one[3])
        const values = loops.flatMap((id) => list(id) || [])
        if (values.length) names = values
        // a helper's own body ((name) => db.collection(name)): the names come from its callers, read above
        else if (new RegExp(`(?:\\(\\s*|\\[\\s*\\w+,\\s*)${arg}\\s*[)\\]]\\s*(?:\\)\\s*)?=>|function\\s*\\w*\\s*\\(\\s*${arg}\\s*\\)`).test(text.slice(Math.max(0, m.index - 300), m.index + m[0].length))) continue
      }
      if (names) { for (const name of names) if (!found.has(name)) found.set(name, rel) } else if (!GENERIC.has(rel)) unknown.push(`${rel}: ${m[0].slice(0, 80)}`)
    }
  }
  return { found, unknown }
}

test('every call that opens a collection has a name the scan can tell', () => {
  assert.deepEqual(collectionsInCode().unknown, [], 'open it by a literal or a constant, or add the file to GENERIC with why')
})

test('what an account can own is a list of collections the code opens by name elsewhere', () => {
  const { found } = collectionsInCode()
  assert.deepEqual(Object.keys(OWNED).filter((name) => !found.has(name)), [])
})

const purged = new Set(purgeSelectors({ _id: 's', shareId: 'share', userId: 'u', slate: { creative: { model: { kind: 'workshop' } } } }).map((one) => one.collection))
const hooked = new Set(Object.values(HOOKED).flat())
const kept = new Set(Object.values(KEPT).flat())

test('every collection the code makes goes with a slate, is cleared by a hook, or is kept for a reason', () => {
  const loose = []
  for (const [name, where] of collectionsInCode().found) if (!purged.has(name) && !hooked.has(name) && !kept.has(name)) loose.push(`${name} (${where})`)
  assert.deepEqual(loose, [], 'put each in trash/core.mjs purgeSelectors, or in HOOKED or KEPT here with why')
})

// My slates leaves out a new slate nothing was done on (slates-opened/hidden.mjs). What is kept in another collection is
// work the slate itself says nothing of, so a collection that names slates shows its slate (BESIDE), or stands here with why
// it can't be the only thing on one. In doubt: BESIDE.
const NOT_BESIDE = {
  'the slate itself, what is remembered of it when it goes, and the list of opened ones': ['slates', 'slateTrash', 'deletedSlates', 'slatesOpened'],
  'written with a save, which the slate\'s own revision and touches tell': ['slateEvents', 'slateOperationRuns', 'slateSnapshots'],
  'who changed which card: a row comes only from a save that changed a board on a slate that is there already, never from making one (board-changes/core.mjs)': ['boardChanges'],
  'a board that was deleted, for its Undo: a row comes only from the save that takes the board off, which changes the slate (boards-away/core.mjs)': ['boardsAway'],
  'sharing it changes the slate (sharingRevision, its settings)': ['slateAccess', 'slateLinkSecrets', 'slateLinkUnlocks', 'guestViews', 'slateJoinNotices'],
  'of a note, a page or a board, which is on the slate': ['designPages', 'iconCreditLegends', 'syncedCards', 'recipeNotes', 'workshopRooms', 'learnKeys', 'learnAttempts', 'learnSessions', 'learnMovedResults'],
  'parts of a row that is in BESIDE: a room, a call listened to, a piece of music, a walkthrough, a connected agent, a link for anyone': ['roomSeats', 'roomResponses', 'roomTallies', 'roomQuestions', 'drawnQuestions',
    'liveNotes', 'liveTranscripts', 'liveLedger', 'liveReceipts', 'liveRoster', 'slateSoundParts', 'slateWalkthroughAudio', 'mcpOutsideActions', 'sharedLinkVersions'],
  'who is there now, or a hand-over between two pages, for minutes; a record of what was done': ['agentPresence', 'slateLive', 'placeHandoffs', 'auditEvents'],
  'making one forgets the slate\'s opened row (rows.mjs forgetSlates); the chat that planned it is written after it': ['slatePresentations', 'slatePresentationConversations'],
  'the oldest live edits: nothing writes them now': ['collaboration'],
}
const NAMES_SLATE = /^(?:slateId|slateShareId|shareId|boardId|watchSlates)$/
// createIndex calls outside server/indexes (scripts/index-sites.test.mjs lets no new one in): whose they are.
const INDEXED_BY = {
  'web/app/server/agents/agentTasks.mjs': ['agentTasks'], 'web/app/server/agents/suggestions.mjs': ['agentSuggestions'], 'web/app/server/attestations/store.mjs': ['slateAttestations'], 'web/app/server/audit/store.mjs': ['auditEvents'],
  'web/app/server/link-protection/meteor.js': ['slateLinkSecrets'], 'web/app/server/presence/agentPresence.mjs': ['agentPresence'], 'web/app/server/rooms/core.mjs': ['rooms'], 'web/app/server/rooms/meteor.js': ['roomAsks'],
  'web/app/server/sharing/email-invites-meteor.js': ['slateEmailInvites'], 'web/app/server/slate-save.js': ['slateEvents'], 'web/app/server/startup.js': ['slatePresentations'], 'web/app/server/teams/from-slate-core.mjs': ['slateLive'],
  'web/app/server/walkthroughs/meteor.js': ['slateWalkthroughs'], 'enterprise/server/live/store.mjs': ['liveSessions', 'liveNotes'], 'enterprise/server/live/transcripts.mjs': ['liveTranscripts'],
  'enterprise/server/meteor.js': ['mcpConnections', 'placeHandoffs', 'mcpOutsideActions'], 'enterprise/server/synced-cards/meteor.js': ['syncedCards'],
}

test('every collection that names a slate shows a new slate in My slates, or says why it need not', async () => {
  const names = new Set([...purged, ...hooked])
  const { default: recipes } = await import('../enterprise/server/indexes/recipes.mjs')
  for (const { collection, key } of [...ALL_INDEXES, ...recipes].map(toSpec)) if (Object.keys(key).some((field) => NAMES_SLATE.test(field))) names.add(collection)
  const sites = DIRS.flatMap((dir) => { try { return files(join(ROOT, dir)) } catch { return [] } }).filter((path) => [...readFileSync(path, 'utf8').matchAll(/createIndex\(\s*\{([^}]*)\}/g)]
    .some((call) => [...call[1].matchAll(/(\w+)['"]?\s*:/g)].some((field) => NAMES_SLATE.test(field[1])))).map((path) => path.slice(ROOT.length))
  assert.deepEqual(sites.sort(), Object.keys(INDEXED_BY).sort(), 'say in INDEXED_BY whose index it is')
  Object.values(INDEXED_BY).flat().forEach((name) => names.add(name))
  const beside = new Set(BESIDE.map(([name]) => name))
  const excepted = Object.values(NOT_BESIDE).flat()
  assert.deepEqual([...names].filter((name) => !beside.has(name) && !excepted.includes(name)), [], 'put each in slates-opened/hidden.mjs BESIDE, or in NOT_BESIDE here with why')
  assert.deepEqual(excepted.filter((name) => beside.has(name) || !names.has(name)), [], 'an exception that is none (any more)')
})

test('no collection is in two of the lists', () => {
  const twice = [...purged].filter((name) => hooked.has(name) || kept.has(name)).concat([...hooked].filter((name) => kept.has(name)))
  assert.deepEqual(twice, [])
})

test('names opened through a constant are found too (none is listed by hand)', () => {
  const { found } = collectionsInCode()
  for (const name of ['recipeNotes', 'liveSessions', 'liveTranscripts', 'connectInstalls', 'githubInstallations', 'infraK8sConnections', 'selfHostUpdateEvents', 'slateEvents']) assert.ok(found.has(name), name)
})

test('these collections go with the slate, or are kept for a reason', () => {
  for (const name of ['workshopRooms', 'slateEvents', 'boardChanges', 'pendingChatCards', 'guestViews', 'approvalRequests', 'aiContent', 'collaboration', 'mcpConnections', 'integrationSlateSettings', 'googleDocLinks', 'googleSlateFiles', 'syncedCards', 'recipeNotes', 'iconCreditLegends']) {
    assert.ok(purged.has(name), `${name} goes with the slate`)
  }
  assert.ok(purged.has('slatePresentationConversations'), 'the chat that planned its presentations goes with it')
  for (const name of ['huddleCalls', 'infographicHeroUses', 'syncedCardBoards']) assert.ok(kept.has(name), `${name} is kept, with why`)
})

test('each part goes by one field: the slate\'s id or its share id', () => {
  for (const { collection, selector } of purgeSelectors({ _id: 's', shareId: 'share', userId: 'u' })) {
    const entries = Object.entries(selector)
    assert.equal(entries.length, 1, collection)
    assert.ok(['s', 'share'].includes(entries[0][1]), collection)
  }
})

// Restated: the rule here was wrong. A presentation is part of the slate it was made from, whoever made it, so it goes with the slate.
test('a student\'s account deleted: their slates take their parts, and the presentations anybody made from them', async () => {
  const { memoryCollection } = await import('./sharing-test-stores.mjs')
  const { createDeletedSlates } = await import('../web/app/server/deleted-slates/core.mjs')
  const stores = new Map()
  const parts = (name) => { if (!stores.has(name)) stores.set(name, memoryCollection()); return stores.get(name) }
  const slates = memoryCollection([{ _id: 'eli-essay', shareId: 'eli-share', userId: 'eli' }, { _id: 'maya-essay', shareId: 'maya-share', userId: 'maya' }])
  await parts('slatePresentations').insertOne({ _id: 'deck-jordan', slateShareId: 'eli-share', userId: 'jordan', name: 'Eli\'s essay, presented' })
  for (const [name, row] of [
    ['comments', { _id: 'c1', slateId: 'eli-essay', userId: 'jordan' }], ['messages', { _id: 'm1', slateShareId: 'eli-share' }],
    ['slateEvents', { _id: 'eli-essay:1', slateId: 'eli-essay' }], ['boardChanges', { _id: 'eli-essay:2', slateId: 'eli-essay' }], ['workshopRooms', { _id: 'eli-share', slateId: 'eli-essay' }],
    ['slateAccess', { _id: 'a1', slateId: 'eli-essay', userId: 'maya' }], ['comments', { _id: 'c2', slateId: 'maya-essay', userId: 'eli' }],
  ]) await parts(name).insertOne(row)
  await parts('slatePresentations').insertOne({ _id: 'deck-maya', slateShareId: 'maya-share', userId: 'jordan', name: 'Maya\'s essay, presented' })
  await parts('slatePresentations').insertOne({ _id: 'tour', slateShareId: 'eli-share', userId: 'jordan', learn: { compiled: true } })
  await parts('slatePresentationConversations').insertOne({ _id: 'chat', slateShareId: 'eli-share', userId: 'jordan' })
  const { madeFrom } = await import('../web/app/server/methods/presentations-made-from.mjs')
  const { createPresentationRemoval } = await import('../web/app/server/methods/presentation-removal-core.mjs')
  const removal = createPresentationRemoval({ rows: parts('slatePresentations'), keyOf: () => null, queue: async () => {} })
  const deleted = createDeletedSlates({ deleted: memoryCollection(), parts, removePresentations: (shareIds) => removal.remove(madeFrom(shareIds)) })
  // the account's delete (roster/student-removal.mjs → deleted-slates/meteor.js deleteSlatesForGood)
  await deleted.removeForGood(slates, { userId: 'eli' })
  assert.equal(await slates.findOne({ _id: 'eli-essay' }), null)
  for (const name of ['comments', 'messages', 'slateEvents', 'boardChanges', 'workshopRooms', 'slateAccess']) {
    assert.equal((await parts(name).find({ $or: [{ slateId: 'eli-essay' }, { slateShareId: 'eli-share' }] }).toArray()).length, 0, `${name} of Eli's slate`)
  }
  assert.equal(await parts('slatePresentations').findOne({ _id: 'deck-jordan' }), null, 'the teacher\'s presentation of Eli\'s slate goes with it')
  assert.equal(await parts('slatePresentationConversations').findOne({ _id: 'chat' }), null, 'and the chat that planned it')
  assert.ok(await parts('slatePresentations').findOne({ _id: 'deck-maya' }), 'one made from a classmate\'s slate stays')
  assert.ok(await parts('slatePresentations').findOne({ _id: 'tour' }), 'a course\'s tour goes with its course')
  assert.ok(await parts('comments').findOne({ _id: 'c2' }), 'what Eli wrote on someone else\'s slate is not part of this')
  assert.ok(await slates.findOne({ _id: 'maya-essay' }))
})
