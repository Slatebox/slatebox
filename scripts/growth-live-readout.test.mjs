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
  assert.match(src, /return \{ on: true, \.\.\.growthSummary\(rows, \{ now, weeks \}\), \.\.\.\(live && \{ live \}\) \}/);
  const page = app("imports/ui/pages/admin/Growth.jsx");
  assert.match(page, /Opens of others’ slates/);
  assert.match(page, /\{data\.live && <Live live=\{data\.live\} \/>\}/);
});
