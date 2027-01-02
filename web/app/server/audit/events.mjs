// The activity log's vocabulary: every action it can hold, the group a filter shows it under and
// the sentence a row reads as, and the one builder every entry passes through. Pure, so the
// recorder, the store, the export and scripts/audit.test.mjs run the same code.
//
// What an entry holds: who (a kind, an account or token id, and a name to show), what (an action
// from AUDIT_ACTIONS), on what (a target: a type, an id and a name), through which door (via), a
// keyed hash of the address it came from, and a few details from a fixed list (old and new names,
// a role, a link mode, a format, a count, a fixed code). Never note text, node data, comment
// bodies or prompts: buildEntry refuses any other detail, and any value that is not a short
// string, a number or a boolean.
import { createHmac, hkdfSync } from 'node:crypto'
import { AUDIT_GROUPS } from '../../imports/api/common/audit-words.mjs'

// The groups a filter shows (shared with the page: imports/api/common/audit-words.mjs).
export { AUDIT_GROUPS }

// id → { group, text }. text is the row's sentence after the person's name; {target} is the
// target's name (or its kind when it has none), {from} {to} {role} {mode} {format} {count}
// {method} {actionId} {domain} {group} {source} {minutes} {windows} the details of the same names.
export const AUDIT_ACTIONS = Object.freeze({
  // Slates
  'slate.created': { group: 'slates', text: 'created {target}' },
  'slate.copied': { group: 'slates', text: 'made {target} as a copy' },
  'slate.renamed': { group: 'slates', text: 'renamed {from} to {to}' },
  'slate.edited': { group: 'slates', text: 'edited {target}' },
  'slate.settingsChanged': { group: 'slates', text: 'changed the settings of {target}' },
  'slate.versionRestored': { group: 'slates', text: 'restored an earlier version of {target}' },
  'slate.deleted': { group: 'slates', text: 'deleted {target}' },
  // The trash (server/trash): a deleted slate is kept 30 days, then deleted for good
  'slate.restored': { group: 'slates', text: 'restored {target} from the trash' },
  'slate.purged': { group: 'slates', text: 'deleted {target} for good' },
  // Signed-off versions (server/attestations): a person marked a version as reviewed
  'diagram.attested': { group: 'slates', text: 'signed off a version of {target} (revision {revision}, SHA-256 {hash})' },
  // Sharing
  'sharing.linkChanged': { group: 'sharing', text: 'made {target} {mode}: people with the link can {role}' },
  'sharing.memberChanged': { group: 'sharing', text: "set a teammate's access to {target}: {role}" },
  'sharing.copyChanged': { group: 'sharing', text: 'turned copying of {target} by its viewers {mode}' },
  'sharing.inviteIssued': { group: 'sharing', text: 'made an invitation link to {target}' },
  'sharing.inviteRevoked': { group: 'sharing', text: 'turned off an invitation link to {target}' },
  'sharing.emailInvite': { group: 'sharing', text: 'invited someone to {target} by email: {role} ({mode})' },
  'sharing.linkProtected': { group: 'sharing', text: 'changed the password or end date of the link to {target}' },
  'sharing.linkShared': { group: 'sharing', text: 'shared {target} with a link anyone can open' },
  'sharing.linkTurnedOff': { group: 'sharing', text: 'turned off the shared link to {target}' },
  'sharing.embedOpened': { group: 'sharing', text: 'opened the embed code of {target}' },
  'sharing.cloudLink': { group: 'sharing', text: 'made a {format} cloud link to a picture of {target}' },
  'sharing.guestAdmitted': { group: 'sharing', text: 'opened {target} as a guest' },
  // Members
  'member.invited': { group: 'members', text: 'invited {count} people to the team' },
  'member.joined': { group: 'members', text: 'joined the team' },
  'member.joinRequested': { group: 'members', text: 'asked to join the team' },
  'member.joinApproved': { group: 'members', text: 'let {target} join the team' },
  'member.joinDenied': { group: 'members', text: 'said no to the request of {target} to join the team' },
  'member.left': { group: 'members', text: 'left the team; their {count} slates went to the owner' },
  'member.roleChanged': { group: 'members', text: 'changed what {target} may do: {role}' },
  'member.removed': { group: 'members', text: 'removed {target} from the team, with {count} slates', modes: { 'handed over': 'removed {target} from the team; their {count} slates went to {to}' } },
  'account.turnedOn': { group: 'members', text: 'turned on the account of {target}' },
  'account.deleted': { group: 'members', text: 'deleted their account' },
  'account.mergedEmpty': { group: 'members', text: 'removed an empty account made with {method} and connected {method} to their own' },
  'team.created': { group: 'members', text: 'made the team {target}' },
  'team.deleted': { group: 'members', text: 'deleted the team {target}' },
  'team.pictureSearchChanged': { group: 'members', text: 'turned picture and icon search {mode} for the team' },
  // Export and download
  'export.team': { group: 'exports', text: 'exported everything the team owns' },
  'export.mermaid': { group: 'exports', text: 'exported {target} as Mermaid' },
  'export.download': { group: 'exports', text: 'downloaded {target} as {format}' },
  'export.google': { group: 'exports', text: 'sent {target} to Google ({format})' },
  'export.vanta': { group: 'exports', text: 'sent a signed-off version of {target} to Vanta ({format}, document {documentId})' },
  'export.evidence': { group: 'exports', text: 'sent a signed-off version of {target} to {provider} ({format})' },
  'import.team': { group: 'exports', text: 'imported a team ({method})' },
  'move.team': { group: 'exports', text: 'moved a team to this server ({method})' },
  // Publishing
  'presentation.published': { group: 'publishing', text: 'published the presentation of {target}' },
  'presentation.unpublished': { group: 'publishing', text: 'unpublished the presentation of {target}' },
  // Walkthroughs (server/walkthroughs): a recorded voice over the presentation; never what was said
  'walkthrough.recorded': { group: 'publishing', text: 'recorded a walkthrough of {target} ({count} seconds)' },
  'walkthrough.deleted': { group: 'publishing', text: 'deleted a walkthrough of {target}' },
  'library.submitted': { group: 'publishing', text: 'sent {target} to the library' },
  'library.published': {
    group: 'publishing',
    text: 'published {target} in the library',
    // what an administrator does with a published item (courses.feature, library.review.feature)
    modes: {
      index: 'let search engines and agents list {target}',
      staff_pick: 'made {target} a staff pick',
      unindex: 'stopped search engines and agents from listing {target}',
      hide: 'hid {target} from the library',
      restore: 'put {target} back in the library',
      list: 'listed {target} in the library',
      keep_link_only: 'kept {target} for people with its link',
    },
  },
  'library.unpublished': { group: 'publishing', text: 'took {target} out of the library' },
  'library.audience_changed': { group: 'publishing', text: 'changed who sees {target} in the library' },
  // library packages (library-everywhere): an item brought in from a package or the Slatebox library, and the server's switch
  'library.imported': { group: 'publishing', text: 'brought {target} into the library ({mode})' },
  'library.sync_changed': { group: 'publishing', text: 'changed getting more from the Slatebox library' },
  // Comments
  'comment.added': { group: 'comments', text: 'commented on {target}' },
  'comment.resolved': { group: 'comments', text: 'resolved comments on {target}' },
  'comment.removed': { group: 'comments', text: 'removed a comment on {target}', modes: { other: 'removed a comment by {from} on {target}' } },
  // Agents and API
  'agent.write': { group: 'agents', text: 'made a change through {actionId}' },
  'token.created': { group: 'agents', text: 'made the access token {target}' },
  'token.revoked': { group: 'agents', text: 'revoked the access token {target}' },
  'integration.invited': { group: 'agents', text: 'brought an outside agent onto {target}' },
  'integration.removed': { group: 'agents', text: 'took an outside agent off a slate' },
  'integration.approved': { group: 'agents', text: 'kept what an outside agent suggested' },
  'integration.changed': { group: 'agents', text: 'changed an integration ({actionId})', modes: { evidence_set: 'set up a recurring evidence send', evidence_stopped: 'stopped a recurring evidence send' } },
  // A place entry run (places.run: "Make a Gamma version"): its action card made, nothing sent yet
  'integration.proposed': { group: 'agents', text: 'asked an outside agent for a change from a Slatebox menu ({source})' },
  // Synced work cards (enterprise/server/synced-cards): a card bound to an issue outside Slatebox
  // (the issue's id only, never its title or the card's words), and which side won a conflict
  'cards.bound': { group: 'agents', text: 'bound a card on {target} to {vendor} issue {to} ({mode})' },
  'cards.unbound': { group: 'agents', text: 'unbound a card on {target} from {vendor} issue {to}' },
  'cards.synced': { group: 'agents', text: 'synced {count} cards on {target} with {vendor}' },
  'cards.conflict': { group: 'agents', text: 'settled a sync conflict on {target}: the {outcome} side of {to} won' },
  // A team's agent policy (enterprise/server/agent-policy): who changed it, and each thing it stopped
  'team.agentPolicyChanged': { group: 'agents', text: 'changed the team\'s agent policy' },
  'agent.blocked': { group: 'agents', text: 'was stopped by the team\'s agent policy ({reason})' },
  // Recipes (enterprise/server/recipes): agents that keep a project's slates up to date
  'recipe.created': { group: 'recipes', text: 'added the recipe {target}' },
  'recipe.updated': { group: 'recipes', text: 'changed the recipe {target}' },
  'recipe.deleted': { group: 'recipes', text: 'deleted the recipe {target}' },
  'recipe.enabled': { group: 'recipes', text: 'turned on the recipe {target}' },
  'recipe.paused': { group: 'recipes', text: 'paused the recipe {target} ({reason})' },
  'recipe.resumed': { group: 'recipes', text: 'resumed the recipe {target}' },
  'recipe.transferred': { group: 'recipes', text: 'took over the recipe {target}' },
  'recipe.run': { group: 'recipes', text: 'ran {target}: {outcome}, {count} slates changed' },
  'recipe.permission_granted': { group: 'recipes', text: 'let {target} make changes outside Slatebox ({kind})' },
  'recipe.permission_revoked': { group: 'recipes', text: 'took back the permission of {target} ({kind})' },
  'recipe.outside_write': { group: 'recipes', text: 'made a change outside Slatebox through {target} ({kind})' },
  'recipe.hook_added': { group: 'recipes', text: 'added a {kind} webhook to {target}' },
  'recipe.hook_removed': { group: 'recipes', text: 'removed a webhook from {target}' },
  'recipe.hook_secret_rotated': { group: 'recipes', text: 'rotated a webhook secret of {target}' },
  // Sync to GitHub: where a recipe keeps its files, and a warning about it the person said yes to
  'recipe.repo_sync_changed': { group: 'recipes', text: 'set Sync to GitHub for {target}: {to}', modes: {
    pull_request: 'set Sync to GitHub for {target}: pull requests in {to}',
    branch: 'set Sync to GitHub for {target}: commits to a branch of {to}',
    default_branch: 'set Sync to GitHub for {target}: commits to the default branch of {to}',
    off: 'turned off Sync to GitHub for {target}',
  } },
  'recipe.repo_sync_confirmed': { group: 'recipes', text: 'said yes to a question about Sync to GitHub for {target}', modes: {
    public: 'agreed that Sync to GitHub for {target} writes to a public repository: {to}',
    default_branch: 'agreed that Sync to GitHub for {target} commits to the default branch of {to}',
    held: 'let files of {target} that were held back go to GitHub ({count})',
  } },
  'recipe.install_enabled': { group: 'recipes', text: 'turned recipes {outcome} on this server' },
  // Living architecture: infrastructure's clouds (a read-only key, sealed; never the key itself)
  'recipe.cloud_connected': { group: 'recipes', text: 'connected {provider} so a recipe can list what runs there' },
  'recipe.cloud_disconnected': { group: 'recipes', text: 'disconnected {provider} from their recipes' },
  // Slatebox Live (enterprise/server/live): the agent that builds a slate from a call. Never what was said.
  'live.session.started': { group: 'live', text: 'started the agent listening to a call on {target} ({source})' },
  'live.session.ended': { group: 'live', text: 'stopped the agent listening to a call on {target} after {minutes} minutes and {windows} updates' },
  'live.settings.changed': { group: 'live', text: 'changed how the agent may listen to calls' },
  'live.transcript.deleted': { group: 'live', text: 'deleted the transcript of a call on {target}' },
  'live.undone': { group: 'live', text: 'took back what the agent added from a call on {target} ({count} updates)' },
  'live.zoom.deauthorized': { group: 'live', text: 'removed the Slatebox app from Zoom' },
  'live.zoom.paired': { group: 'live', text: 'paired their Zoom account to sign in to Slatebox inside Zoom' },
  'live.zoom.unpaired': { group: 'live', text: 'removed {count} Zoom sign-in pairing(s) from their account' },
  'live.optout': { group: 'live', text: 'had the agent stop hearing someone in a call on {target} ({count} so far)' },
  // Sign-in
  'signin.succeeded': { group: 'signin', text: 'signed in ({method})' },
  'signin.failed': { group: 'signin', text: 'failed to sign in ({method})' },
  'signin.breakGlass': { group: 'signin', text: 'signed in without single sign-on ({method})' },
  'signout': { group: 'signin', text: 'signed out' },
  // Connected sign-ins (Profile › Sign-in, server/social-signin/connect.js): {method} is Google, GitHub or Microsoft
  'signin.methodConnected': { group: 'signin', text: 'connected {method} sign-in to their account' },
  'signin.methodRemoved': { group: 'signin', text: 'removed {method} sign-in from their account' },
  // Single sign-on (server/sso calls audit.record with these)
  'sso.connectionSaved': { group: 'sso', text: 'saved the sign-in connection {target}' },
  'sso.connectionRemoved': { group: 'sso', text: 'removed the sign-in connection {target}' },
  'sso.domainAdded': { group: 'sso', text: 'added the domain {domain}' },
  'sso.domainVerified': { group: 'sso', text: 'verified the domain {domain}' },
  'sso.domainLost': { group: 'sso', text: 'lost the verification of {domain}' },
  'sso.domainRemoved': { group: 'sso', text: 'removed the domain {domain}' },
  'sso.policyChanged': { group: 'sso', text: 'changed the sign-in rules' },
  // LMSs over LTI 1.3 (server/lti calls audit.record with these)
  'lti.platformSaved': { group: 'signin', text: 'registered or changed the LMS {target}' },
  'lti.platformRemoved': { group: 'signin', text: 'removed the LMS {target}' },
  'lti.personNamed': { group: 'signin', text: 'said who the renamed person of {target} is' },
  'lti.registrationLinkMade': { group: 'signin', text: 'made a link to register an LMS' },
  'lti.rosterSynced': { group: 'members', text: 'brought in the class list of {target} ({count} people)' },
  // SCIM (server/scim calls audit.record with these)
  'scim.tokenCreated': { group: 'scim', text: 'made a provisioning token {target}' },
  'scim.tokenRevoked': { group: 'scim', text: 'revoked the provisioning token {target}' },
  'scim.userCreated': { group: 'scim', text: 'added {target}' },
  'scim.userAttached': { group: 'scim', text: 'brought the existing account {target} into the team' },
  'scim.userUpdated': { group: 'scim', text: 'updated {target}' },
  'scim.userDeactivated': { group: 'scim', text: 'deactivated {target}, moving {count} slates' },
  'scim.userReactivated': { group: 'scim', text: 'reactivated {target}' },
  'scim.userRemoved': { group: 'scim', text: 'stopped provisioning {target} (the account stays, turned off)' },
  'scim.groupCreated': { group: 'scim', text: 'added the group {target}' },
  'scim.groupUpdated': { group: 'scim', text: 'changed the group {target}' },
  'scim.groupRemoved': { group: 'scim', text: 'removed the group {target}' },
  'scim.groupMapped': { group: 'scim', text: 'mapped {target} to {role}' },
  'scim.roleChanged': { group: 'scim', text: 'changed the role of {target} to {role} through its directory groups' },
  'scim.recipientSet': { group: 'scim', text: 'chose {target} to receive the slates of people turned off' },
  // Projects (server/projects): drives of slates, their folders and who they are shared with
  // Slatebox Classes (server/roster): a teacher's classes and a district's roster connections
  'class.created': { group: 'classes', text: 'added the class {target}' },
  'class.codeRotated': { group: 'classes', text: 'made a new class code for {target}' },
  'class.cardsPrinted': { group: 'classes', text: 'printed {count} sign-in cards for {target}', modes: { replaced: 'printed {count} new sign-in cards for {target}, to replace earlier ones' } },
  'class.studentAdded': { group: 'classes', text: 'added {count} students to {target}' },
  'class.studentRemoved': { group: 'classes', text: 'removed a student from {target}' },
  'class.ended': { group: 'classes', text: 'ended the class {target}' },
  'class.studentConfirmed': { group: 'classes', text: 'said who a student is in {target}', modes: { undone: 'said a student of {target} is the same student after all, and gave them their account from before back' } },
  'class.joined': { group: 'classes', text: 'joined {target}' },
  'class.settingsChanged': { group: 'classes', text: 'turned {mode} for {target}' },
  'class.copiedForward': { group: 'classes', text: 'copied {count} slates from {from} into {target}' },
  'roster.connected': { group: 'classes', text: 'connected the school roster {target}' },
  'roster.studentsConfirmed': { group: 'classes', text: 'said who the renamed students of {target} are', modes: { undone: 'said {count} students of {target} are the same students after all, and gave them their accounts from before back' } },
  'roster.staffConfirmed': { group: 'classes', text: 'said who the renamed staff of {target} are' },
  'roster.synced': { group: 'classes', text: 'synced the school roster {target}' },
  'roster.disconnected': { group: 'classes', text: 'disconnected the school roster {target}' },
  'roster.policyChanged': { group: 'classes', text: 'changed the classroom policy of {target}' },
  // the switch "Students 13 and older may move their certificates to a personal account": who, and which way
  'roster.certificateMovesChanged': { group: 'classes', text: 'turned certificate moves {mode} for {target}' },
  'roster.ageBandSet': { group: 'classes', text: 'set a school\'s age band in {target} to {to}' },
  // a teacher's own list that had ended, found with a teacher again before its students were deleted (roster/service.mjs)
  'roster.listKept': { group: 'classes', text: 'opened the class list {target} again: someone still teaches it' },
  'roster.studentDeleted': { group: 'classes', text: 'deleted a student from {target}' },
  'roster.exported': { group: 'classes', text: 'exported the school roster {target}' },
  // replaced: their account took over from the one the roster made for them
  'roster.linked': { group: 'classes', text: 'linked their account to {target}', modes: { replaced: 'linked their account to {target}, and {count} classes came to it from the account the roster made for them. That account keeps its slates' } },
  'roster.deleted': { group: 'classes', text: 'deleted {count} accounts and classes of {target} after its retention' },
  'project.created': { group: 'projects', text: 'made the project {target}' },
  'project.renamed': { group: 'projects', text: 'renamed the project {from} to {to}' },
  'project.deleted': { group: 'projects', text: 'deleted the project {target}, with {count} of its owner\'s slates' },
  'project.folder_created': { group: 'projects', text: 'made the folder {target}' },
  'project.folder_deleted': { group: 'projects', text: 'deleted the folder {target}' },
  'project.slate_moved': { group: 'projects', text: 'moved {target} {mode}' },
  'project.access_changed': { group: 'projects', text: 'shared {target} ({mode}): {role}' },
  'project.link_changed': { group: 'projects', text: 'set the link to {target}: people with it can {role}' },
  'project.recipes_paused': { group: 'projects', text: 'set the recipes in {target}: {mode}' },
  // Auto-organize with the agent (server/projects/organize.mjs): a person kept a proposal, or undid it
  'project.reorganized': { group: 'projects', text: 'reorganized {target}: {count} slates moved, {mode}' },
  'project.reorganize_undone': { group: 'projects', text: 'undid a reorganize of {target}: {count} slates put back' },
  // Feedback (server/feedback): never the text, only its kind and where it went
  // Free Slatebox Pro for teachers and staff (server/education): who was verified, granted, turned off or
  // lapsed, and the schools an administrator added or blocked
  'education.verified': { group: 'education', text: 'verified as a teacher or staff member ({source})' },
  'education.granted': { group: 'education', text: 'gave {target} free access for teachers and staff for a year' },
  'education.revoked': { group: 'education', text: 'turned off free access for teachers and staff for {target}: {reason}' },
  'education.lapsed': { group: 'education', text: 'ended free access for teachers and staff for {target}: not renewed' },
  'education.review.approved': { group: 'education', text: 'approved a request for free access for teachers and staff ({domain})' },
  'education.review.denied': { group: 'education', text: 'turned down a request for free access for teachers and staff ({domain})', modes: { blocked: 'turned down a request for free access for teachers and staff, and blocked {domain}' } },
  'education.domain.added': { group: 'education', text: 'added {target} to the recognized schools' },
  'education.domain.blocked': { group: 'education', text: 'blocked {target} from school verification' },
  // Slatebox staff's educator mode (imports/api/education/staff-mode.mjs): a preview, never a real verification
  'education.staffToggle': { group: 'education', text: 'turned educator mode (staff preview) {mode}' },
  'feedback.sent': { group: 'feedback', text: 'sent feedback ({kind}) to {to}' },
  'feedback.statusChanged': { group: 'feedback', text: 'marked a feedback item {to}' },
  'feedback.replied': { group: 'feedback', text: 'replied to a feedback item by email' },
  'feedback.deleted': { group: 'feedback', text: 'deleted a feedback item' },
  'feedback.centralChanged': { group: 'feedback', text: 'turned sending feedback to Slatebox {outcome} on this server' },
  // The anonymous install count's switch in Admin › Registration (server/installs/telemetry-meteor.js)
  'telemetry.changed': { group: 'cloudConnect', text: 'turned the anonymous install count {outcome} on this server' },
  // Slatebox Cloud Connect, on a self-hosted server (web/app/server/cloud-connect, enterprise/server/connect):
  // fixed codes and counts only
  'cloudConnect.paired': { group: 'cloudConnect', text: 'paired this server with a Slatebox Cloud team' },
  'cloudConnect.disconnected': { group: 'cloudConnect', text: 'disconnected this server from Slatebox Cloud' },
  'cloudConnect.removedByCloud': { group: 'cloudConnect', text: 'this server was removed on Slatebox Cloud' },
  'cloudConnect.serviceChanged': { group: 'cloudConnect', text: 'turned {service} from Slatebox Cloud {outcome}' },
  'cloudConnect.providerSourceChanged': { group: 'cloudConnect', text: 'set {vendor} to connect through {source}' },
  'cloudConnect.vendorConnected': { group: 'cloudConnect', text: 'connected a {vendor} account through Slatebox Cloud' },
  'cloudConnect.vendorDisconnected': { group: 'cloudConnect', text: 'disconnected a {vendor} account made through Slatebox Cloud' },
  'cloudConnect.relayBound': { group: 'cloudConnect', text: 'bound {surface} to agent models from Slatebox Cloud' },
  // Slatebox Cloud Connect, in a Cloud team's log (enterprise/server/connect-hub): the team's paired servers
  'connectInstall.paired': { group: 'cloudConnect', text: 'paired the server {target} with the team' },
  'connectInstall.removed': { group: 'cloudConnect', text: 'removed the server {target} ({count} connections ended)' },
  'connectInstall.suspended': { group: 'cloudConnect', text: 'paused or turned back on the server {target} ({reason})' },
  'connectInstall.expired': { group: 'cloudConnect', text: 'the server {target} ended after 90 days unseen ({count} connections ended)' },
  'connectInstall.keysRotated': { group: 'cloudConnect', text: 'the server {target} changed its keys' },
  'connectInstall.limitChanged': { group: 'cloudConnect', text: 'changed the limits of the server {target}' },
  'connectGrant.issued': { group: 'cloudConnect', text: 'a {vendor} account was connected on the server {target}' },
  'connectGrant.revoked': { group: 'cloudConnect', text: 'a {vendor} connection on the server {target} ended ({reason})' },
  // Dot voting (server/voting): never who voted for what, only that a vote started, was revealed or cleared
  'vote.started': { group: 'voting', text: 'started a dot vote on {target} ({count} dots each)' },
  'vote.revealed': { group: 'voting', text: 'revealed the dot vote on {target} ({count} dots)' },
  'vote.cleared': { group: 'voting', text: 'cleared the dot vote on {target}' },
  // Private rounds (server/ideas): never an idea or who wrote it, only that a round started, was revealed or cleared
  'ideas.started': { group: 'voting', text: 'started a private round on {target}' },
  'ideas.revealed': { group: 'voting', text: 'revealed the private round on {target} ({count} ideas)' },
  'ideas.cleared': { group: 'voting', text: 'cleared the private round on {target}' },
  // Knowledge checks (server/learn): never the answers, only that they were changed
  'learn.keySet': { group: 'slates', text: 'changed the answers of the knowledge check on {target}' },
  // Courses (server/learn/courses.mjs): a project's course record and its published versions
  'learn.course_changed': { group: 'projects', text: 'changed the course {target} ({mode})', modes: { 'course slates': 'made the course {target} into slates (version {revision})' } },
  'learn.course_published': { group: 'projects', text: 'published the course {target}: version {count}' },
  // Certificates and assignments (Learn U4): a certificate's place in its course's chain (seq, chain) is kept here,
  // so a certificate changed or removed later is seen on /verify
  'learn.credential_issued': { group: 'projects', text: 'earned the certificate of the course {target} ({count}%)' },
  'learn.credential_revoked': { group: 'projects', text: 'revoked a certificate of the course {target}' },
  // a school deleted a student's account: their certificate's place in the chain stays, the person is never named
  'learn.credential_erased': { group: 'projects', text: 'deleted a certificate of the course {target} with its account' },
  // a student moved a certificate to their own account (learn/certificate-move.mjs): never the account it went to
  'learn.certificate_moved': { group: 'projects', text: 'moved a certificate of the course {target} to its holder\'s own account' },
  'learn.assigned': { group: 'projects', text: 'assigned the course {target} ({mode})' },
  'learn.unassigned': { group: 'projects', text: 'took back an assignment of the course {target}' },
  // Building a course with the agent (server/learn/builder.mjs): a kept outline is learn.course_changed; an undo is its own
  'learn.build_undone': { group: 'projects', text: 'undid a kept course suggestion on {target} ({mode})' },
  // Group exercises (server/learn/sessions.mjs): a run started and ended, with how many earned the step
  'learn.exercise_started': { group: 'projects', text: 'started a group exercise of the course {target} ({mode})' },
  'learn.exercise_closed': { group: 'projects', text: 'ended a group exercise of the course {target}: {count} credited' },
  // Team learning (enterprise/server/learn): the courses a team assigns on its own
  'learn.team_rules_changed': { group: 'members', text: 'changed the team\'s course rules ({count})' },
  // Training and exercise evidence (enterprise/server/learn/evidence.mjs): a signed training report or after-action
  // report made (attestationId is the report's id), and one sent to a compliance tool
  'learn.evidence_made': { group: 'projects', text: 'signed {kind} evidence for the course {target}' },
  'export.training_evidence': { group: 'exports', text: 'sent {kind} evidence to {provider} ({format})' },
  // Nested slates: the slate shown above another in its trail
  'slate.parent_set': { group: 'slates', text: 'set the slate above {target}: {to}' },
  // The log itself
  'audit.exported': { group: 'log', text: 'exported the activity log ({format})' },
  'audit.viewedByStaff': { group: 'log', text: 'opened the activity log (Slatebox staff)' },
  'audit.gap': { group: 'log', text: 'an entry was never written' },
})

export const AUDIT_ACTION_IDS = Object.freeze(Object.keys(AUDIT_ACTIONS))
export const ACTOR_KINDS = Object.freeze(['person', 'guest', 'agent', 'integration', 'scim', 'sso', 'system', 'staff'])
export const VIAS = Object.freeze(['app', 'api', 'mcp', 'exec', 'scim', 'sso', 'system'])
export const TARGET_TYPES = Object.freeze(['slate', 'team', 'person', 'token', 'comment', 'presentation', 'library', 'connection', 'domain', 'group', 'log', 'integration', 'project', 'recipe', 'server'])
// The only details an entry may carry. Values: a string of at most DETAIL_MAX characters, a
// number or a boolean.
export const DETAIL_KEYS = Object.freeze([
  'from', 'to', 'role', 'mode', 'format', 'count', 'method', 'reason', 'actionId', 'source',
  'reported', 'protocol', 'preset', 'domain', 'group', 'scope', 'staff',
  // whose comment was removed (their account's id; the name is from)
  'authorId',
  // projects: the project (drive or folder) an entry is about and where a slate went
  'projectId', 'targetProjectId',
  // recipes
  'instanceId', 'recipeId', 'runId', 'outcome', 'kind', 'hookId',
  // Slatebox Live: where the audio came from (source, above), how long, which speech-to-text provider,
  // how many updates it saved, and how long transcripts are kept
  'minutes', 'provider', 'windows', 'retentionDays',
  // signed-off versions: the record, the hash of the version, its revision, whether the person
  // who signed off also changed it, and the record's place in the slate's chain (seq, chain)
  'attestationId', 'hash', 'revision', 'selfReview', 'ownChange', 'statedNoChanges', 'seq', 'chain',
  // evidence sent to a compliance platform: the document it went into there (Vanta), or where in
  // the tool (a control, document, test or task id)
  'documentId', 'evidenceTarget',
  // Slatebox Cloud Connect: which vendor, which service, which agent feature (fixed codes)
  'vendor', 'service', 'surface',
  // course certificates (Slatebox Learn): the certificate (its place in the chain is seq and chain, above)
  'certificateId',
])
export const DETAIL_MAX = 120
export const NAME_MAX = 120
const ID = /^[A-Za-z0-9_.:@|-]{1,200}$/
const SCOPE = /^(server|[A-Za-z0-9_-]{1,64})$/

// field: which part of the entry the log does not keep, by its name (details.via, target.type), never what it held.
export class AuditEntryError extends Error {
  constructor(message, field = null) {
    super(message)
    this.name = 'AuditEntryError'
    this.field = field
  }
}

const refuse = (message, field) => {
  throw new AuditEntryError(message, field)
}

// A name as an entry keeps it: one line, at most NAME_MAX characters.
export const clipName = (value, max = NAME_MAX) => {
  if (value === undefined || value === null) return undefined
  // eslint-disable-next-line no-control-regex -- control characters are what this removes
  const text = String(value).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) return undefined
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function cleanActor(actor) {
  if (!actor || typeof actor !== 'object') refuse('An entry needs an actor.', 'actor')
  const allowed = ['kind', 'userId', 'tokenId', 'tokenName', 'integrationId', 'label', 'visitor']
  const extra = Object.keys(actor).filter((key) => !allowed.includes(key) && actor[key] !== undefined)
  if (extra.length) refuse(`An actor holds no ${extra.join(', ')}.`, `actor.${extra[0]}`)
  if (!ACTOR_KINDS.includes(actor.kind)) refuse(`actor.kind is one of ${ACTOR_KINDS.join(', ')}.`, 'actor.kind')
  const out = { kind: actor.kind }
  for (const key of ['userId', 'tokenId', 'integrationId', 'visitor']) {
    if (actor[key] === undefined || actor[key] === null) continue
    if (typeof actor[key] !== 'string' || !ID.test(actor[key])) refuse(`actor.${key} is an id.`, `actor.${key}`)
    out[key] = actor[key]
  }
  const tokenName = clipName(actor.tokenName)
  if (tokenName) out.tokenName = tokenName
  out.label = clipName(actor.label) || defaultLabel(out)
  return out
}

function defaultLabel(actor) {
  if (actor.kind === 'agent') return actor.tokenName ? `Agent (${actor.tokenName})` : 'An agent'
  if (actor.kind === 'guest') return 'A guest'
  if (actor.kind === 'scim') return 'Your directory (SCIM)'
  if (actor.kind === 'sso') return 'Single sign-on'
  if (actor.kind === 'staff') return 'Slatebox staff'
  if (actor.kind === 'integration') return 'An integration'
  if (actor.kind === 'system') return 'Slatebox'
  return 'Someone'
}

function cleanTarget(target) {
  if (target === undefined || target === null) return null
  if (typeof target !== 'object') refuse('target is { type, id, name }.', 'target')
  const extra = Object.keys(target).filter((key) => !['type', 'id', 'name'].includes(key) && target[key] !== undefined)
  if (extra.length) refuse(`A target holds no ${extra.join(', ')}.`, `target.${extra[0]}`)
  if (!TARGET_TYPES.includes(target.type)) refuse(`target.type is one of ${TARGET_TYPES.join(', ')}.`, 'target.type')
  const out = { type: target.type }
  if (target.id !== undefined && target.id !== null) {
    if (typeof target.id !== 'string' || !ID.test(target.id)) refuse('target.id is an id.', 'target.id')
    out.id = target.id
  }
  const name = clipName(target.name)
  if (name) out.name = name
  return out
}

function cleanDetails(details) {
  if (details === undefined || details === null) return null
  if (typeof details !== 'object' || Array.isArray(details)) refuse('details is an object.', 'details')
  const out = {}
  for (const [key, value] of Object.entries(details)) {
    if (value === undefined || value === null) continue
    if (!DETAIL_KEYS.includes(key)) refuse(`An entry keeps no "${key}": only ${DETAIL_KEYS.join(', ')}.`, `details.${key}`)
    if (typeof value === 'string') out[key] = clipName(value, DETAIL_MAX) ?? ''
    else if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) out[key] = value
    else refuse(`details.${key} is a short text, a number or true or false.`, `details.${key}`)
  }
  return Object.keys(out).length ? out : null
}

/**
 * The entry as it is stored, before its place in the chain (seq, entryHash): checked and trimmed.
 * Throws AuditEntryError for anything the log does not keep.
 *   { scope, at, action, actor, target?, slateId?, orgId?, via, ipHash?, details?, expiresAt? }
 */
export function buildEntry(input) {
  if (!input || typeof input !== 'object') refuse('An entry is an object.')
  const allowed = ['scope', 'at', 'action', 'actor', 'target', 'slateId', 'orgId', 'via', 'ipHash', 'details', 'expiresAt']
  const extra = Object.keys(input).filter((key) => !allowed.includes(key) && input[key] !== undefined)
  if (extra.length) refuse(`An entry holds no ${extra.join(', ')}.`, extra[0])
  if (typeof input.scope !== 'string' || !SCOPE.test(input.scope)) refuse('scope is a team id or "server".', 'scope')
  if (!Object.hasOwn(AUDIT_ACTIONS, input.action)) refuse(`There is no action ${input.action} in the log's catalog.`, 'action')
  const at = input.at instanceof Date ? input.at : new Date(input.at)
  if (Number.isNaN(at.getTime())) refuse('at is a time.', 'at')
  if (!VIAS.includes(input.via)) refuse(`via is one of ${VIAS.join(', ')}.`, 'via')
  const entry = { scope: input.scope, at, action: input.action, actor: cleanActor(input.actor), via: input.via }
  const target = cleanTarget(input.target)
  if (target) entry.target = target
  for (const key of ['slateId', 'orgId']) {
    if (input[key] === undefined || input[key] === null) continue
    if (typeof input[key] !== 'string' || !ID.test(input[key])) refuse(`${key} is an id.`, key)
    entry[key] = input[key]
  }
  if (input.ipHash !== undefined && input.ipHash !== null) {
    if (typeof input.ipHash !== 'string' || !/^[a-f0-9]{16,64}$/.test(input.ipHash)) refuse('ipHash is a hex digest.', 'ipHash')
    entry.ipHash = input.ipHash
  }
  const details = cleanDetails(input.details)
  if (details) entry.details = details
  if (input.expiresAt !== undefined && input.expiresAt !== null) {
    const expiresAt = input.expiresAt instanceof Date ? input.expiresAt : new Date(input.expiresAt)
    if (Number.isNaN(expiresAt.getTime())) refuse('expiresAt is a time.', 'expiresAt')
    entry.expiresAt = expiresAt
  }
  return entry
}

/**
 * The keyed hash an entry keeps for the address a request came from: HMAC-SHA-256 with a key
 * derived per scope (HKDF from the server's key encryption key), so the same address hashes
 * differently in two teams' logs and no hash can be looked up without the server. The raw address
 * is never stored. Null without a master key or an address.
 */
export function createAddressHasher(masterKey) {
  if (!masterKey) return () => null
  const keys = new Map()
  const keyFor = (scope) => {
    if (!keys.has(scope)) keys.set(scope, Buffer.from(hkdfSync('sha256', masterKey, Buffer.from('slatebox-audit-address'), Buffer.from(String(scope)), 32)))
    return keys.get(scope)
  }
  return (scope, address) => {
    const text = typeof address === 'string' ? address.trim().replace(/^::ffff:/i, '').toLowerCase() : ''
    if (!text || text.length > 64) return null
    return createHmac('sha256', keyFor(scope)).update(text).digest('hex').slice(0, 32)
  }
}

export const DAY = 86_400_000
export const CLOUD_RETENTION_DAYS = 365

/**
 * How long entries are kept: Slatebox Cloud a year (a team exports to keep more); a self-hosted
 * server settings.audit.retentionDays (SLATEBOX_AUDIT_RETENTION_DAYS): at least 30, 0 for ever.
 * → a number of days, or null for ever.
 */
export function retentionDays({ cloud, settings }) {
  if (cloud) return CLOUD_RETENTION_DAYS
  const value = settings?.audit?.retentionDays
  if (value === 0) return null
  if (!Number.isInteger(value)) return CLOUD_RETENTION_DAYS
  return Math.max(30, value)
}

export const expiryFor = (at, days) => (days === null ? null : new Date(new Date(at).getTime() + days * DAY))

// A recipe's cloud by its name (enterprise/common/recipes/infra-providers.mjs; scripts/infra-cloud-connect.test.mjs holds them equal)
const CLOUDS = { hetzner: 'Hetzner Cloud', aws: 'AWS', gcp: 'Google Cloud', azure: 'Azure', linode: 'Akamai (Linode)', scaleway: 'Scaleway' }
const CLOUD_ENTRY = /^recipe\.cloud_/

/** The row's sentence, after the person's name. */
export function describeEntry(entry) {
  const spec = AUDIT_ACTIONS[entry?.action]
  if (!spec) return entry?.action || ''
  const details = entry.details || {}
  const target = entry.target?.name || (entry.target?.type ? `a ${entry.target.type}` : 'something')
  return (spec.modes?.[details.mode] || spec.text).replace(/\{([a-zA-Z]+)\}/g, (_, key) => {
    if (key === 'target') return target
    const value = (key === 'provider' && CLOUD_ENTRY.test(entry.action) && CLOUDS[details[key]]) || details[key]
    return value === undefined || value === null || value === '' ? '?' : String(value)
  })
}

export const groupOf = (action) => AUDIT_ACTIONS[action]?.group || null
export const actionsInGroup = (group) => AUDIT_ACTION_IDS.filter((id) => AUDIT_ACTIONS[id].group === group)
