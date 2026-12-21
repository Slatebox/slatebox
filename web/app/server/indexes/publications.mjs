// The indexes the publications in server/publications.js read by (2026-12-11 posture audit, speed P1-6, edges B16),
// beside the launch ones (launch.mjs). scripts/publication-indexes.test.mjs checks every publication's selector has
// an index whose leading keys cover it.
export default [
  // a slate's live transcript, newest first
  ['transcripts', { slateShareId: 1, timestamp: -1 }, { name: 'pub_slate_transcripts' }],
  // one agent request's rows (conversations only: aiDerived)
  ['aiContent', { aid: 1, aiDerived: 1 }, { name: 'pub_agent_request' }],
  // the slates' live edits after the canvas's last save
  ['collaboration', { slateId: 1, dated: 1 }, { name: 'pub_slate_edits' }],
  // a person's teams other than their current one (orgUsers, teamPeople: { $or: [{ orgId }, { 'teams.orgId' }] })
  ['users', { 'teams.orgId': 1 }, { name: 'pub_team_members' }],
  // a team's grants, a team's settings
  ['permissions', { orgId: 1 }, { name: 'pub_team_permissions' }],
  ['organizationSettings', { orgId: 1 }, { name: 'pub_team_settings' }],
  // a person's own grants, read for everyone in this server's live rooms (common/relay-seat-prints.mjs)
  ['permissions', { userId: 1 }, { name: 'live_person_permissions' }],
  // the live rooms' passes and the servers that watch them (common/relay-seat-record.mjs)
  ['relaySeats', { server: 1 }, { name: 'live_seats_of_server' }],
  ['relaySeats', { expireAt: 1 }, { name: 'live_seats_end', expireAfterSeconds: 0 }],
  ['relayServers', { expireAt: 1 }, { name: 'live_servers_end', expireAfterSeconds: 0 }],
  // a person's approval requests on one slate
  ['approvalRequests', { slateId: 1, userId: 1, type: 1 }, { name: 'pub_slate_approvals' }],
  // the demand and live readout (admin.growth): the last week's guest views, newest first (edges B16)
  ['guestViews', { timestamp: -1 }, { name: 'pub_guest_views_recent' }],
]
