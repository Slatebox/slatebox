// Slatebox fork (package.js): upstream, the build tool writes a tree of the hashes of all dynamic
// modules here, into the eager bundle (about 47 KB brotli for 2,300 modules). Here the tree is
// fetched once, as the page starts (imports wait for it at most WAIT_MS), from the server, which makes it from the
// build's manifest (versions-manifest.js). The page's runtime config names its build's tree
// (__meteor_runtime_config__.dynamicImportVersions), so a page from an earlier deploy never takes
// a later build's versions: its request finds no such tree and it keeps no module in its cache.
// The versions only key the IndexedDB cache (cache.js), used in production in the browser, so
// nothing is fetched elsewhere.
var VERSIONS_PATH = "/__meteor__/dynamic-import/versions/";
var KEY_PATTERN = /^[0-9a-f]{32}$/;
var versions = null;
var pending = null;

var METEOR_PREFIX = '/node_modules/meteor/';

function usesCache() {
  return Meteor.isClient && ! Meteor.isCordova && Meteor.isProduction;
}

function versionsKey() {
  var config = typeof __meteor_runtime_config__ === "object" &&
    __meteor_runtime_config__;
  var key = config && config.dynamicImportVersions;
  return typeof key === "string" && KEY_PATTERN.test(key) ? key : null;
}

// The key of this page's build, named with every request for modules (client.js) and in the answer to it (server.js):
// null where nothing is kept (development: a changed module keeps its page).
exports.build = function () {
  return usesCache() ? versionsKey() : null;
};

// Where an answer names its build, beside the modules' own folders ("node_modules", "imports", ...).
exports.BUILD_FIELD = "/build";

// Resolves with the tree (an empty one where there is none to use). A failed request is asked
// again by the next import; until then modules are fetched and not cached.
exports.load = function () {
  if (versions) {
    return Promise.resolve(versions);
  }
  if (pending) {
    return pending;
  }
  var key = exports.build();
  if (! key) {
    versions = {};
    return Promise.resolve(versions);
  }
  pending = fetch(require("./urls.js").absolute(VERSIONS_PATH + key + ".json"))
    .then(function (res) {
      if (res.ok) return res.json();
      // No build has this page's tree (a later deploy): no cache for this page.
      if (res.status === 404) return {};
      throw res;
    })
    .then(function (tree) {
      versions = tree && typeof tree === "object" ? tree : {};
      pending = null;
      return versions;
    }, function () {
      pending = null;
      return {};
    });
  return pending;
};

// How long an import waits for the versions before it goes on without the cache. A repeat visit reads the tree from
// the browser's cache in a few ms; on a first visit the cache is empty, so an import gains nothing by waiting, and a
// stalled request must never hold the page's first import (upstream had no request here to stall).
exports.WAIT_MS = 1500;

// Resolves once the versions are in, or after WAIT_MS, whichever is first. A late tree is still used: by this
// import when it stores what it fetched, and by every later import.
exports.ready = function () {
  if (versions) {
    return Promise.resolve(versions);
  }
  return Promise.race([
    exports.load(),
    new Promise(function (resolve) {
      setTimeout(resolve, exports.WAIT_MS);
    })
  ]);
};

// Ask for the tree as the page starts, not at its first import, so the request runs while the rest of the bundle
// evaluates instead of in front of the first module request (every page imports at boot: its route's page).
if (usesCache()) {
  exports.load();
}

exports.get = function (id) {
  var tree = versions || {};
  var version = null;

  id.split("/").some(function (part) {
    if (part) {
      // If the tree contains identifiers for Meteor packages with colons
      // in their names, the colons should not have been replaced by
      // underscores, but there's a bug that results in that behavior, so
      // for now it seems safest to be tolerant of underscores here.
      // https://github.com/meteor/meteor/pull/9103
      tree = tree[part] || tree[part.replace(":", "_")];
    }

    if (! tree) {
      // Terminate the search without reassigning version.
      return true;
    }

    if (typeof tree === "string") {
      version = tree;
      return true;
    }
  });

  return version;
};

function getFlatModuleArray(tree) {
  var parts = [""];
  var result = [];

  function walk(t) {
    if (t && typeof t === "object") {
      Object.keys(t).forEach(function (key) {
        parts.push(key);
        walk(t[key]);
        parts.pop();
      });
    } else if (typeof t === "string") {
      result.push(parts.join("/"));
    }
  }

  walk(tree);

  return result;
}

// If Package.appcache is loaded, preload additional modules after the
// core bundle has been loaded.
function precacheOnLoad(event) {
  // Check inside onload to make sure Package.appcache has had a chance to
  // become available.
  if (! Package.appcache) {
    return;
  }

  // Prefetch in chunks to reduce overhead. If we call module.prefetch(id)
  // multiple times in the same tick of the event loop, all those modules
  // will be fetched in one HTTP POST request.
  function prefetchInChunks(modules, amount) {
    Promise.all(modules.splice(0, amount).map(function (id) {
      return new Promise(function (resolve, reject) {
        module.prefetch(id).then(resolve).catch(
          function (err) {
            // we probably have a : _ mismatch
            // what can get wrong if we do the replacement
            // 1. a package with a name like a_b:package will not resolve
            // 2. someone falsely imports a_package that does not exist but a
            // package a:package exists, so this one gets imported and its usage
            // will fail
            if (id.indexOf(METEOR_PREFIX) === 0) {
              module.prefetch(
                METEOR_PREFIX + id.replace(METEOR_PREFIX, '').replace('_', ':')
              ).then(resolve).catch(reject);
            } else {
              reject(err);
            }
          })
      });
    })).then(function () {
      if (modules.length > 0) {
        setTimeout(function () {
          prefetchInChunks(modules, amount);
        }, 0);
      }
    });
  }

  // Get a flat array of modules and start prefetching.
  exports.load().then(function (tree) {
    prefetchInChunks(getFlatModuleArray(tree), 50);
  });
}

// Use window.onload to only prefetch after the main bundle has loaded.
if (global.addEventListener) {
  global.addEventListener('load', precacheOnLoad, false);
} else if (global.attachEvent) {
  global.attachEvent('onload', precacheOnLoad);
}
