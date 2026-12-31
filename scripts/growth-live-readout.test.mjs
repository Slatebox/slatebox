// The growth readout's live numbers (web/app/server/growth/live-readout.mjs, admin.growth `live`): "opens of others'
// slates" (guestViews receipts: distinct slates, distinct people, staff and probes left out) beside "joined live" (the
// together step), with the old `joins` kept for one release.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { liveReadout } from "../web/app/server/growth/live-readout.mjs";
import { libraryCollection } from "./library-test-stores.mjs";

const NOW = Date.parse("2026-12-10T15:00:00.000Z");
const H = 3_600_000;
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");

test("opens of others' slates: receipts, distinct slates, distinct people; staff, probes and owners left out", async () => {
  const views = libraryCollection([
    // today: one guest opens two slates, one member opens one slate on two devices (one receipt each)
    { _id: "1", slateId: "s1", userId: null, guestCollaboratorId: "g1", slateOwnerUserId: "own", timestamp: NOW - 1 * H },
    { _id: "2", slateId: "s2", userId: null, guestCollaboratorId: "g1", slateOwnerUserId: "own", timestamp: NOW - 2 * H },
    { _id: "3", slateId: "s1", userId: "m1", guestCollaboratorId: "c1", slateOwnerUserId: "own", timestamp: NOW - 3 * H },
    { _id: "4", slateId: "s1", userId: "m1", guestCollaboratorId: "c2", slateOwnerUserId: "own", timestamp: NOW - 4 * H },
    // staff and probe viewers, and an owner's own receipt: left out
    { _id: "5", slateId: "s3", userId: "staff", guestCollaboratorId: "c3", slateOwnerUserId: "own", timestamp: NOW - 1 * H },
    { _id: "6", slateId: "s3", userId: "probe", guestCollaboratorId: "c4", slateOwnerUserId: "own", timestamp: NOW - 1 * H },
    { _id: "7", slateId: "s4", userId: "own", guestCollaboratorId: "c5", slateOwnerUserId: "own", timestamp: NOW - 1 * H },
    // three days ago: in the week, not today
    { _id: "8", slateId: "s5", userId: null, guestCollaboratorId: "g9", slateOwnerUserId: "o2", timestamp: NOW - 72 * H },
    // ten days ago: in neither
    { _id: "9", slateId: "s6", userId: null, guestCollaboratorId: "g8", slateOwnerUserId: "o2", timestamp: NOW - 240 * H },
  ]);
  const togetherRows = [
    { day: "2026-12-10", step: "together", kind: "member", n: 1 },
    { day: "2026-12-10", step: "together", kind: "guest", n: 1 },
    { day: "2026-12-08", step: "together", kind: "guest", n: 2 },
    { day: "2026-12-01", step: "together", kind: "guest", n: 5 },
    { day: "2026-12-10", step: "share", n: 9 },
  ];
  let asked = null;
  const live = await liveReadout({ views, togetherRows, now: NOW, leftOut: async (ids) => { asked = ids; return new Set(["staff", "probe"]); } });
  assert.deepEqual(asked.sort(), ["m1", "own", "probe", "staff"], "only viewer accounts are looked up");
  assert.deepEqual(live.today.opensOfOthers, { opens: 4, slates: 2, people: 2 });
  assert.deepEqual(live.today.joinedLive, { slates: 2, member: 1, guest: 1 });
  assert.equal(live.today.joins, 4, "the old name, kept one release, is the opens");
  assert.deepEqual(live.week.opensOfOthers, { opens: 5, slates: 3, people: 3 });
  assert.deepEqual(live.week.joinedLive, { slates: 4, member: 1, guest: 3 });
  assert.equal(live.truncated, false);
  // counts only: no slate, account or guest id in what goes back
  assert.doesNotMatch(JSON.stringify(live), /s1|g1|m1|own|staff/);
});

test("admin.growth carries the live readout (the method the launch watch reads); the Growth page shows it", () => {
  const src = app("server/growth/meteor.js");
  assert.match(src, /const live = await liveReadout\(\{/);
  assert.match(src, /const summary = growthSummary\(rows, \{ now, weeks \}\)/);
  assert.match(src, /const pro = await proBreakdown\(\{users:Meteor\.users\.rawCollection\(\),people,since:summary\.since,now,/);
  assert.match(src, /const subscriptions = pro\?\.bySource \?\? null/);
  assert.match(src, /const activity = campaignActivity\(rows, \{ since: summary\.since, now, subscriptions: pro\?\.byCampaign, signups: signupAccounts \}\)/);
  assert.match(src, /const signupAccounts = await people\.find\(\{ probe: \{ \$ne: true \}, 'steps\.signup': \{ \$gte: summary\.since \} \}/);
  assert.match(src, /projection: \{ _id: 0, interests: 1, source: 1, campaign: 1, 'steps\.signup': 1, 'steps\.activated': 1, 'steps\.share': 1 \}/);
  assert.match(src, /const onboarding = signupAccounts && interestSummary\(signupAccounts\)/);
  assert.match(src, /return \{ on: true, emails, onboarding, \.\.\.summary, subscriptions, campaignActivity: activity, \.\.\.\(live && \{ live \}\), \.\.\.\(visibility && \{ visibility \}\) \}/);
  const page = app("imports/ui/pages/admin/Growth.jsx");
  assert.match(page, /<Campaigns rows=\{data\.campaigns\} activity=\{data\.campaignActivity\} \/>/);
  assert.match(page, /<Onboarding report=\{data\.onboarding\} \/>/);
  assert.match(page, /Opens of others’ slates/);
  assert.match(page, /\{data\.live && <Live live=\{data\.live\} \/>\}/);
});

// growth/funnel-dropoffs-1216: PROD read 322 opens of others' slates by 321 people in a week, 249 of them on one public
// slate, every 7 seconds while a ship ran: the ship's canvas checks (Lighthouse, Playwright) on /canvas/4a3f28d306, each
// a fresh browser with no cookie, so a new guest id each time. A receipt now says when a crawler, a headless browser or
// our own probe made it, and these counts leave it out.
test("opens of others' slates: a receipt marked automated or probe is left out; the receipt is still written", async () => {
  const { admissionMarks } = await import("../web/app/server/methods/guest-admission.mjs");
  const lighthouse = { "user-agent": "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse" };
  const headless = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/143.0.0.0 Safari/537.36" };
  const unfurl = { "user-agent": "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)" };
  const probe = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 slatebox-probe/1" };
  const person = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36" };
  assert.deepEqual(admissionMarks(lighthouse), { automated: true, probe: false });
  assert.deepEqual(admissionMarks(headless), { automated: true, probe: false });
  assert.deepEqual(admissionMarks(unfurl), { automated: true, probe: false });
  assert.deepEqual(admissionMarks(probe), { automated: false, probe: true });
  assert.deepEqual(admissionMarks(person), { automated: false, probe: false });
  assert.deepEqual(admissionMarks(null), { automated: false, probe: false });

  const rows = [
    { _id: "a", slateId: "s1", userId: null, guestCollaboratorId: "g1", slateOwnerUserId: "own", timestamp: NOW - 1 * H, automated: false, probe: false },
    // a receipt from before the marks: counted as before
    { _id: "b", slateId: "s2", userId: null, guestCollaboratorId: "g2", slateOwnerUserId: "own", timestamp: NOW - 2 * H },
  ];
  // the ship's checks: thirty fresh browsers on one slate, seven seconds apart, and one probe
  for (let i = 0; i < 30; i++) rows.push({ _id: `c${i}`, slateId: "gate", userId: null, guestCollaboratorId: `${3402269333 + i}`, slateOwnerUserId: "staff", timestamp: NOW - H + i * 7000, automated: true, probe: false });
  rows.push({ _id: "p", slateId: "gate", userId: null, guestCollaboratorId: "p1", slateOwnerUserId: "staff", timestamp: NOW - H, automated: false, probe: true });
  const live = await liveReadout({ views: libraryCollection(rows), now: NOW });
  assert.deepEqual(live.today.opensOfOthers, { opens: 2, slates: 2, people: 2 });
  assert.deepEqual(live.week.opensOfOthers, { opens: 2, slates: 2, people: 2 });

  // the server writes the marks from the connection's headers on every admission (organizations.trackGuest)
  const admission = app("server/methods/guest-admission.mjs");
  assert.match(admission, /export async function recordGuestAdmission\(\{ views \}, slate, viewer, visitor, now = Date\.now\(\), headers = null\)/);
  assert.match(admission, /\.\.\.admissionMarks\(headers\),/);
  const orgs = app("server/methods/organizations.js");
  assert.match(orgs, /recordGuestAdmission\(\{ views: GuestViews\.rawCollection\(\) \}, slate, viewer, visitor, Date\.now\(\), headers\)/);
  assert.match(orgs, /opts\.guestCollaboratorId,\n\s+connection\?\.httpHeaders \?\? null\n\s+\)/);
});
