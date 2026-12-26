// Slatebox's copy of Meteor's dynamic-import 0.8.1 (Meteor 3.6.1), the one change being where the
// versions of the dynamic modules come from.
//
// Upstream, the build tool writes a tree of every dynamic module's path and sha1 hash into this
// package's dynamic-versions.js, so every page downloads it first: 2,358 modules, about 150 KB
// minified and 47 KB brotli of the app's eager bundle (r25, 2026-12-16), read only when a dynamic
// import() runs, to key the IndexedDB cache of fetched modules (cache.js). Here the server makes
// the same tree from the build's manifest (versions-manifest.js; each module's hash is the hash of
// the bytes the server sends) and serves it under a key that changes with any module; the page's
// runtime config names its build's key, and the page fetches it as it starts (cached by the browser for
// a year, so later visits read it from disk). A page from an earlier deploy finds no tree under its
// key and keeps no module in its cache, so no module is ever stored under a version it does not have.
// A page also names its build with every request for modules, and takes only an answer of that build: a server of another
// one refuses (while a release rolls out, both stand behind one address).
//
// Every other file is upstream's, byte for byte, except client.js (fetch waits for the versions, takes its own build's answers only,
// and neither the browser's store nor a request that is never answered holds it forever;
// the URL logic moved to urls.js unchanged) and server.js (the versions route, the runtime
// config hook and the refusal). FORK.json records the upstream files' hashes; scripts/dynamic-versions-lazy.test.mjs
// fails when Meteor's release or this package's pinned version moves, so the copy is redone from the
// new upstream, and checks the copied files against the installed upstream package when it is there.
Package.describe({
  name: "dynamic-import",
  version: "0.8.1",
  summary: "Runtime support for Meteor 1.5 dynamic import(...) syntax",
  documentation: null
});

Package.onUse(function (api) {
  // Do not allow this package to be used in pre-Meteor 1.5 apps.
  api.use("isobuild:dynamic-import@1.5.0");

  api.use("modules");
  api.use("promise");
  api.use("fetch");
  api.use("modern-browsers");
  api.use("inter-process-messaging", "server");
  api.use("hot-module-replacement", { weak: true });

  api.mainModule("client.js", "client");
  api.mainModule("server.js", "server");
  api.addFiles("client.js", "server", { lazy: true });
  api.addFiles([
    "cache.js",
    "common.js",
    "dynamic-versions.js",
    "request-batches.js",
    "request-limits.js",
    "security.js",
    "urls.js"
  ], ["client", "server"], { lazy: true });
  api.addFiles("versions-manifest.js", "server", { lazy: true });
});
