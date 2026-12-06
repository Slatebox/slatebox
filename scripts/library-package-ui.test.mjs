// The browser side of library packages: Download package on every public item page (a course's too, outside the course
// player), Upload a package in My library, Get more from the Slatebox library on a self-hosted server with Copy into my
// install, Admin › Library's switch, and the words they show (packageCopy.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { canDownloadPackage, copyPath, hereLine, importErrorText, packageDownloadName, readPackageFile, signInLine, sourceLine } from "../web/app/imports/ui/components/library/packages/packageCopy.mjs";
import { licenseLine } from "../web/app/imports/ui/components/library/gallery/galleryCopy.mjs";

const read = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), "utf8");

test("the words: what may be downloaded, where a list came from, what is already here, and why an import failed", () => {
  assert.equal(canDownloadPackage({ kind: "course" }), true);
  assert.equal(canDownloadPackage({ kind: "slate", status: "published" }), true);
  assert.equal(canDownloadPackage({ kind: "slate", status: "draft" }), false);
  assert.equal(canDownloadPackage({ kind: "recipe" }), false);
  assert.equal(canDownloadPackage({ kind: "integration" }), false);
  assert.equal(packageDownloadName({ item: { title: "Security awareness: basics!", version: 3 } }), "security-awareness-basics-v3.slatebox.json");
  assert.equal(sourceLine({ source: "cloud" }), "Live from the Slatebox library.");
  assert.match(sourceLine({ source: "snapshot", reason: "sync_off", builtAt: "2026-12-05T00:00:00Z" }), /^Getting more from the Slatebox library is off here, so this is the copy this server carries \(from Dec \d, 2026\)\.$/);
  assert.match(sourceLine({ source: "cache", fetchedAt: "2026-12-04T00:00:00Z" }), /can’t be reached just now/);
  assert.equal(hereLine({}), null);
  assert.equal(hereLine({ here: { version: 2, newer: true } }), "A newer version is available (you have version 2).");
  assert.equal(hereLine({ here: { version: 3, newer: false } }), "Already on this server.");
  assert.equal(importErrorText({ error: "tampered" }), "This package was changed after it was made, so it was not brought in.");
  assert.equal(copyPath({ copy: { projectId: "p1" } }), "/projects/p1");
  assert.equal(copyPath({ copy: { shareId: "s1" } }), "/canvas/s1");
  assert.deepEqual(readPackageFile("nope"), { problem: "This file is not a library package (it is not JSON)." });
  const read1 = readPackageFile(JSON.stringify({ format: "slatebox-library-package", item: { kind: "course", title: "C" }, source: { origin: "https://app.slatebox.com" }, attribution: { author: "Slatebox" }, license: { id: "CC-BY-SA-4.0" } }));
  assert.deepEqual([read1.title, read1.kind, read1.origin, read1.license], ["C", "Course", "app.slatebox.com", "CC BY-SA 4.0"]);
  assert.equal(licenseLine({ license: "CC-BY-SA-4.0", authorName: "Ben" }), "Free to use, change and share under CC BY-SA 4.0, crediting Ben. Copies stay CC BY-SA.");
  assert.equal(licenseLine({ origin: "builtin" }), "Free to use, change and share under CC BY 4.0, crediting Slatebox.");
});

test("the pages: Download package (a course's below its page), Upload a package, Get more on a self-hosted server only, the admin switch", () => {
  const item = read("pages/LibraryItem.jsx");
  assert.equal((item.match(/<DownloadPackageButton item=\{item\}/g) || []).length, 2, "on a course's page and every other item's");
  assert.match(item, /data-library-upstream/);
  assert.match(read("pages/MyLibrary.jsx"), /<ImportPackageDialog open=\{importing\}/);
  const routes = read("SBRoutes.jsx");
  assert.match(routes, /selfHostedServer\(Meteor\.settings\) && <Route path="\/library\/more" element=\{<LibraryMore \/>\} \/>/);
  assert.ok(routes.indexOf('path="/library/more"') < routes.indexOf('path="/library/:slug"'), "before an item's own address");
  assert.match(read("pages/Library.jsx"), /selfHostedServer\(Meteor\.settings\) && <Button component=\{RouterLink\} to="\/library\/more"/);
  assert.match(read("pages/LibraryReview.jsx"), /<LibrarySyncCard \/>/);
  const more = read("pages/LibraryMore.jsx");
  assert.match(more, /libraryApi\.importPackage\(\{ remote: \{ itemId: entry\.id \}, copy: true \}\)/);
  assert.match(more, /Copy into my install/);
  assert.match(more, /cursor: answer\.next/, "a list past 50 items shows more");
});

test("a course people made on Slatebox Cloud: the row says 'Sign in to Slatebox Cloud to copy this course.' until this server has its Cloud account", () => {
  assert.equal(signInLine({ signIn: true }, { account: { set: false } }), "Sign in to Slatebox Cloud to copy this course.");
  assert.equal(signInLine({ signIn: true }, { account: { set: true } }), null);
  assert.equal(signInLine({}, { account: { set: false } }), null);
  assert.match(importErrorText({ error: "cloud_sign_in", reason: "Sign in to Slatebox Cloud to copy this course." }), /^Sign in to Slatebox Cloud to copy this course\. An administrator adds this server’s Slatebox Cloud account in Admin › Library\./);
  assert.match(importErrorText({ error: "cloud_sign_in", reason: "Slatebox Cloud did not accept this server’s sign-in. Ask an administrator to sign in to Slatebox Cloud again in Admin › Library." }), /did not accept/);
  const more = read("pages/LibraryMore.jsx");
  assert.match(more, /data-more-sign-in=\{entry\.id\}/);
  assert.match(more, /disabled=\{!signedIn \|\| Boolean\(busy\) \|\| Boolean\(needsCloud\)\}/);
  const card = read("components/library/packages/LibrarySyncCard.jsx");
  assert.match(card, /libraryApi\.setSync\(\{ cloudToken \}\)/);
  assert.match(card, /type="password" label="Slatebox Cloud API token"/, "the token is never shown as typed");
  // autoComplete="off" is ignored on password fields: the token takes the secret-field attributes (2026-12-06)
  assert.match(card, /secretInputAttrs\('cloud api token'\)/, "a saved sign-in is never autofilled into the token");
  assert.match(card, /data-library-cloud-account=/);
});
