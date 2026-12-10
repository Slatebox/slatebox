// Library demand (web/app/server/library/demand.mjs): per-item views, plays, shares, completes and copies, once per
// person or browser, item, event and day; staff, probes, crawlers and authors left out; marks and daily rows with a TTL
// and no personal data; the popular order counts plays as well as copies; Admin › Library review › Demand's table.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  BROWSER_DEMAND_EVENTS, DEMAND_EVENTS, DEMAND_TTL_DAYS, completionRate, createLibraryDemand, ensureDemandIndexes, fetcherOf, whoKey,
} from "../web/app/server/library/demand.mjs";
import { libraryCollection, makeLibrary } from "./library-test-stores.mjs";
import { DEMAND_COLUMNS, DEMAND_FINE, demandKindLabel, demandRate } from "../web/app/imports/ui/pages/admin/library-demand-view.mjs";

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");
const T0 = Date.parse("2026-12-10T12:00:00.000Z");
const DAY = 86_400_000;

function world(extra = []) {
  const items = libraryCollection([
    { _id: "deck", kind: "presentation", status: "published", title: "Deck", slug: "deck", authorId: "ann", counts: { copies: 0 }, popularity: 0 },
    { _id: "course", kind: "course", status: "published", title: "Course", slug: "course", authorId: "ann", popularity: 0 },
    { _id: "info", kind: "slate", format: "infographic", status: "published", title: "Info", slug: "info", authorId: "ann", popularity: 0 },
    { _id: "draft", kind: "presentation", status: "draft", title: "Draft", slug: "draft", authorId: "ann" },
    ...extra,
  ]);
  const counters = libraryCollection();
  let at = T0;
  const demand = createLibraryDemand({ items, counters, now: () => at, secret: "test-secret" });
  return { items, counters, demand, setNow: (value) => { at = value; } };
}

test("events: the browser reports four, the server counts copies too", () => {
  assert.deepEqual([...DEMAND_EVENTS], ["view", "play", "share", "complete", "copy"]);
  assert.deepEqual([...BROWSER_DEMAND_EVENTS], ["view", "play", "share", "complete"]);
});

test("one person counts once per item, event and day; again the next day", async () => {
  const { demand, items, counters, setNow } = world();
  assert.equal(await demand.count({ item: "deck", event: "play", who: { userId: "ben" } }), true);
  assert.equal(await demand.count({ item: "deck", event: "play", who: { userId: "ben" } }), false, "same day: once");
  assert.equal(await demand.count({ item: "deck", event: "view", who: { userId: "ben" } }), true, "another event counts");
  assert.equal(await demand.count({ item: "course", event: "play", who: { userId: "ben" } }), true, "another item counts");
  assert.equal(await demand.count({ item: "deck", event: "play", who: { userId: "cat" } }), true, "another person counts");
  setNow(T0 + DAY);
  assert.equal(await demand.count({ item: "deck", event: "play", who: { userId: "ben" } }), true, "the next day counts again");
  const deck = await items.findOne({ _id: "deck" });
  assert.equal(deck.counts.plays, 3);
  assert.equal(deck.counts.views, 1);
  assert.equal(deck.popularity, 2, "a play adds to popularity once per account and item, not again the next day");
  const day = await counters.findOne({ _id: "demand-day:deck:2026-12-10" });
  assert.deepEqual(day.n, { play: 2, view: 1 });
  assert.equal(day.itemKind, "presentation");
});

test("a browser with no account counts by its visitor id; a share picture by its link preview service", async () => {
  const { demand } = world();
  assert.equal(await demand.count({ item: "deck", event: "view", who: { visitor: "abcdef0123456789" } }), true);
  assert.equal(await demand.count({ item: "deck", event: "view", who: { visitor: "abcdef0123456789" } }), false);
  assert.equal(await demand.count({ item: "deck", event: "view", who: { visitor: "short" } }), false, "a visitor id that is not one");
  assert.equal(await demand.count({ item: "deck", event: "view", who: {} }), false, "nobody to count");
  assert.equal(await demand.count({ item: "deck", event: "view", who: { fetcher: "slackbot" } }), false, "a fetcher only shares");
  assert.equal(await demand.count({ item: "deck", event: "share", who: { fetcher: "slackbot" } }), true);
  assert.equal(await demand.count({ item: "deck", event: "share", who: { fetcher: "slackbot" } }), false);
  assert.equal(await demand.count({ item: "deck", event: "share", who: { fetcher: "twitterbot" } }), true);
  assert.equal(whoKey("view", { userId: "u1", visitor: "abcdef0123456789" }), "u:u1", "an account wins over a visitor id");
  assert.equal(fetcherOf("Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)"), "slackbot");
  assert.equal(fetcherOf("facebookexternalhit/1.1"), "facebookexternalhit");
  assert.equal(fetcherOf("Mozilla/5.0 (compatible; Discordbot/2.0)"), "discordbot");
  assert.equal(fetcherOf(""), null);
  assert.equal(fetcherOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"), null, "a browser loading the picture is not a share");
  assert.equal(fetcherOf("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"), null, "a search crawler is not a share");
  assert.equal(fetcherOf("curl/8.4.0"), null);
});

test("staff, probes, crawlers and the item's author are never counted; nor unpublished items or integrations", async () => {
  const { demand, counters } = world([{ _id: "int", kind: "integration", status: "published", title: "MCP", slug: "int" }]);
  assert.equal(await demand.count({ item: "deck", event: "play", who: { userId: "s", staff: true } }), false);
  assert.equal(await demand.count({ item: "deck", event: "play", who: { userId: "p", probe: true } }), false);
  assert.equal(await demand.count({ item: "deck", event: "play", who: { visitor: "abcdef0123456789", automated: true } }), false);
  assert.equal(await demand.count({ item: "deck", event: "copy", who: { userId: "ann" } }), false, "the author");
  assert.equal(await demand.count({ item: "draft", event: "view", who: { userId: "ben" } }), false, "not published");
  assert.equal(await demand.count({ item: "int", event: "view", who: { userId: "ben" } }), false, "integrations are not library demand");
  assert.equal(await demand.count({ item: "deck", event: "like", who: { userId: "ben" } }), false, "an unknown event");
  assert.equal(counters.docs.length, 0, "nothing was written");
});

test("rows hold no personal data and go by a TTL", async () => {
  const { demand, counters } = world();
  await demand.count({ item: "deck", event: "view", who: { userId: "ben-account-id" } });
  await demand.count({ item: "deck", event: "view", who: { visitor: "visitor0123456789" } });
  const text = JSON.stringify(counters.docs);
  assert.doesNotMatch(text, /ben-account-id|visitor0123456789/, "no account or visitor id in any row");
  const marks = counters.docs.filter((row) => row.kind === "demand-mark");
  assert.equal(marks.length, 2);
  for (const row of marks) {
    assert.deepEqual(Object.keys(row).sort(), ["_id", "demandExpiresAt", "kind"]);
    assert.equal(row.demandExpiresAt.getTime(), T0 + 2 * DAY, "a mark goes two days later");
  }
  const day = counters.docs.find((row) => row.kind === "demand-day");
  assert.deepEqual(Object.keys(day).sort(), ["_id", "day", "demandExpiresAt", "itemId", "itemKind", "kind", "n"]);
  assert.equal(day.demandExpiresAt.getTime(), Date.parse("2026-12-10T00:00:00Z") + DEMAND_TTL_DAYS * DAY);
  const made = [];
  await ensureDemandIndexes({ createIndex: async (keys, options) => { made.push([keys, options]); } });
  assert.deepEqual(made[0], [{ demandExpiresAt: 1 }, { expireAfterSeconds: 0 }], "the TTL index");
  // a different secret makes different marks: they cannot be matched to an account without the server's key
  const other = world();
  const otherDemand = createLibraryDemand({ items: other.items, counters: other.counters, now: () => T0, secret: "another" });
  await otherDemand.count({ item: "deck", event: "view", who: { userId: "ben-account-id" } });
  assert.notEqual(other.counters.docs.find((row) => row.kind === "demand-mark")._id, marks[0]._id);
});

test("count never throws (safely); countStrict says what broke", async () => {
  const broken = { findOne: async () => { throw new Error("down"); } };
  const demand = createLibraryDemand({ items: broken, counters: libraryCollection() });
  assert.equal(await demand.count({ item: "deck", event: "view", who: { userId: "ben" } }), false);
  await assert.rejects(demand.countStrict({ item: "deck", event: "view", who: { userId: "ben" } }), /down/);
});

test("the demand table: 14 days of views, plays, completes, copies and finish rate, most played and copied first", async () => {
  const { demand, setNow } = world();
  // 15 days ago: outside the window
  setNow(T0 - 15 * DAY);
  await demand.count({ item: "info", event: "play", who: { userId: "old" } });
  setNow(T0 - 3 * DAY);
  for (const userId of ["b", "c", "d", "e"]) await demand.count({ item: "course", event: "play", who: { userId } });
  await demand.count({ item: "course", event: "complete", who: { userId: "b" } });
  setNow(T0);
  for (const userId of ["b", "c"]) await demand.count({ item: "deck", event: "view", who: { userId } });
  await demand.count({ item: "deck", event: "play", who: { userId: "b" } });
  await demand.count({ item: "deck", event: "complete", who: { userId: "b" } });
  for (const userId of ["x", "y", "z", "w"]) await demand.count({ item: "deck", event: "copy", who: { userId } });
  await demand.count({ item: "info", event: "view", who: { userId: "b" } });
  const table = await demand.table();
  assert.equal(table.days, 14);
  assert.equal(table.since, "2026-11-27");
  assert.deepEqual(table.rows.map((row) => row.itemId), ["deck", "course", "info"], "plays + copies, then views");
  const [deck, course, info] = table.rows;
  assert.deepEqual(deck, { itemId: "deck", kind: "presentation", title: "Deck", slug: "deck", views: 2, plays: 1, completes: 1, copies: 4, shares: 0, completionRate: 100 });
  assert.equal(course.completionRate, 25);
  assert.equal(info.kind, "infographic");
  assert.equal(info.plays, 0, "the play 15 days ago is outside the window");
  assert.equal(info.completionRate, null);
  assert.deepEqual(table.totals, { views: 3, plays: 5, completes: 2, copies: 4, shares: 0, completionRate: 40 });
  assert.equal(completionRate({ plays: 0, completes: 3 }), null);
  assert.equal(completionRate({ plays: 2, completes: 5 }), 100, "never more than 100");
});

test("popularity cannot be pumped: visitor ids, guest accounts and replays add plays, never popularity", async () => {
  const { demand, items, setNow } = world();
  for (let i = 0; i < 5; i++) assert.equal(await demand.count({ item: "deck", event: "play", who: { visitor: `made-up-visitor-${i}` } }), true);
  assert.equal(await demand.count({ item: "deck", event: "play", who: { userId: "guest1", guest: true } }), true);
  assert.equal(await demand.count({ item: "deck", event: "view", who: { userId: "dan" } }), true);
  assert.equal(await demand.count({ item: "deck", event: "play", who: { userId: "dan" } }), true);
  setNow(T0 + 3 * DAY);
  assert.equal(await demand.count({ item: "deck", event: "play", who: { userId: "dan" } }), true, "counted for the day's demand");
  const deck = await items.findOne({ _id: "deck" });
  assert.equal(deck.counts.plays, 8);
  assert.equal(deck.popularity, 1, "only dan's first play adds to popularity");
});

test("/api/v1/library popular order counts plays as well as copies", async () => {
  const lib = makeLibrary({ slates: libraryCollection(), saveCore: {}, now: () => T0 });
  await lib.ready;
  const at = new Date(T0);
  await lib.items.insertOne({ _id: "copied", kind: "presentation", status: "published", title: "Copied once", slug: "copied-once", summary: "s", authorId: "ann", origin: "user", category: "plan", publishedAt: at, counts: { copies: 1 }, popularity: 1 });
  await lib.items.insertOne({ _id: "played", kind: "presentation", status: "published", title: "Played a lot", slug: "played-a-lot", summary: "s", authorId: "ann", origin: "user", category: "plan", publishedAt: new Date(T0 - DAY), counts: { copies: 0 }, popularity: 0 });
  const demand = createLibraryDemand({ items: lib.items, counters: lib.counters, now: () => T0 });
  for (const userId of ["b", "c", "d"]) await demand.count({ item: "played", event: "play", who: { userId } });
  const popular = await lib.library.list(null, { sort: "popular", kind: "presentation" });
  const order = popular.items.map((item) => item.id).filter((id) => id === "played" || id === "copied");
  assert.deepEqual(order, ["played", "copied"], "three plays outrank one copy");
  const newest = await lib.library.list(null, { sort: "new", kind: "presentation" });
  assert.deepEqual(newest.items.map((item) => item.id).filter((id) => id === "played" || id === "copied"), ["copied", "played"]);
});

test("a copy made through the library core is counted for the day (countCopy), never failing the copy", async () => {
  const src = app("server/library/core.mjs");
  assert.match(src, /countCopy = async \(\) => false,/);
  assert.match(src, /await Promise\.resolve\(countCopy\(\{ item, userId: principal\?\.userId \?\? null \}\)\)\.catch\(\(\) => false\)/);
  assert.match(app("server/library/meteor.js"), /countCopy: countLibraryCopy,/);
});

test("the Meteor side: administrators only for the table, rate limits, exclusions, no growth gate (self-host counts locally)", () => {
  const src = app("server/library/demand-meteor.js");
  assert.match(src, /async \[CONSTANTS\.methods\.admin\.libraryDemand\]\(options\) \{\n\s*if \(!\(await isInstanceAdmin\(this\.userId\)\)\) throw new Meteor\.Error\('denied'/);
  assert.match(src, /return demand\.table\(\{ days \}\)/);
  assert.match(src, /if \(automatedFromHeaders\(headers\)\) return false/);
  assert.match(src, /if \(input\.probe === true \|\| probeFromHeaders\(headers\)\) who\.probe = true/);
  assert.match(src, /isStaff\(user, await staffDomains\(\)\) \|\| \(!user\.isAnonymous && \(await isInstanceAdmin\(userId\)\)\)/);
  assert.match(src, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.libraryDemand, connectionId: \(\) => true \}, 30, 60000\)/);
  assert.doesNotMatch(src, /growthOn|cloudOn/, "counted on every server, kept on it");
  assert.doesNotMatch(src, /fetch\(|https?:\/\//, "nothing is sent anywhere");
  assert.match(app("server/main.js"), /import '\.\/library\/demand-meteor'/);
  assert.match(app("server/learn/public-catalog-meteor.js"), /onShared: countSharePicture/);
  assert.match(app("server/learn/course-og.mjs"), /onShared\(\{ slug, userAgent: String\(req\.headers\['user-agent'\] \|\| ''\) \}\)/);
});

test("the browser reports a page's view, a player's start, a copied link and the last step", () => {
  const client = app("imports/ui/components/library/libraryDemand.js");
  assert.match(client, /if \(!itemId \|\| privacySignal\(\)\) return/);
  assert.match(client, /uncountedBrowser\(\{ location: window\.location, remembered \}\)/);
  assert.match(client, /CONSTANTS\.methods\.libraryDemand/);
  assert.match(app("imports/ui/pages/LibraryItem.jsx"), /reportLibraryDemand\('view', body\.item\)/);
  assert.match(app("imports/ui/pages/LibraryItem.jsx"), /const copyItemLink = async \(\) => \{\n\s*reportLibraryDemand\('share', item\)/);
  assert.match(app("imports/ui/pages/LibraryPlay.jsx"), /if \(answer\?\.item\) reportLibraryDemand\('play', answer\.item\)/);
  assert.match(app("imports/ui/components/library/LibraryNext.jsx"), /reportLibraryDemand\('complete', item\)/);
  assert.match(app("imports/ui/components/learn/CourseSlatePlayer.jsx"), /if \(step\?\.kind !== 'finale' \|\| recalling\) return\n\s*\/\/[^\n]*\n\s*reportLibraryDemand\('complete', state\.item\)/);
});

test("Admin › Library review › Demand: its columns and words", () => {
  assert.deepEqual(DEMAND_COLUMNS.map((column) => column.id), ["item", "views", "plays", "completes", "copies", "shares", "completionRate"]);
  assert.equal(demandKindLabel("component"), "Smart component");
  assert.equal(demandKindLabel("nope"), "Item");
  assert.equal(demandRate(40), "40%");
  assert.equal(demandRate(null), "–");
  assert.doesNotMatch(DEMAND_FINE, /\bAI\b/);
  const review = app("imports/ui/pages/LibraryReview.jsx");
  assert.match(review, /<Tab value=\{DEMAND_TAB\} label="Demand" data-testid="queue-tab-demand" \/>/);
  assert.match(review, /if \(tab === DEMAND_TAB\) return undefined/);
  assert.match(app("imports/ui/pages/admin/LibraryDemand.jsx"), /CONSTANTS\.methods\.admin\.libraryDemand, \{ days: 14 \}/);
});
