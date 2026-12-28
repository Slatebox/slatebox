var Module = module.constructor;
var cache = require("./cache.js");
var meteorInstall = require("meteor/modules").meteorInstall;
var dynamicVersions = require("./dynamic-versions.js");

// Fix for Safari 14 bug (https://bugs.webkit.org/show_bug.cgi?id=226547), do not delete this unused var
var idb = global.indexedDB;

// Call module.dynamicImport(id) to fetch a module and any/all of its
// dependencies that have not already been fetched, and evaluate them as
// soon as they arrive. This runtime API makes it very easy to implement
// ECMAScript dynamic import(...) syntax.
Module.prototype.dynamicImport = function (id) {
  var module = this;
  return module.prefetch(id).then(function () {
    return getNamespace(module, id);
  });
};

// Called by Module.prototype.prefetch if there are any missing dynamic
// modules that need to be fetched.
meteorInstall.fetch = function (ids) {
  // Slatebox fork (package.js): the versions arrive as the page starts, not in the eager bundle.
  return dynamicVersions.ready().then(function () {
    return fetchWithVersions(ids);
  });
};

// Slatebox fork: how long the browser's own store may take to answer. It reads in a few ms; a store that never answers
// (a WebKit fault, or another tab holding it) held the page's code forever. Then the modules are fetched, as on a miss.
var CACHE_MS = 3000;
function cachedWithin(ms, versions) {
  return new Promise(function (resolve, reject) {
    var timer = setTimeout(function () {
      var none = Object.create(null);
      Object.keys(versions).forEach(function (id) { none[id] = null; });
      resolve(none);
    }, ms);
    cache.checkMany(versions).then(function (sources) {
      clearTimeout(timer);
      resolve(sources);
    }, function (error) {
      clearTimeout(timer);
      reject(error);
    });
  });
}

// Slatebox fork: a request the server has not begun to answer after this long is dropped and asked once more; the second
// is left to take as long as it takes. The server answers in well under a second, and the request is small, so 20 s is
// generous to a slow phone. Once the answer has begun, it is never cut off, however slow.
var ANSWER_MS = 20000;
function post(url, body) {
  var options = { method: "POST", body: body };
  if (typeof AbortController !== "function") {
    return fetch(url, options);
  }
  var controller = new AbortController();
  var late = false;
  var timer = setTimeout(function () {
    late = true;
    controller.abort();
  }, ANSWER_MS);
  options.signal = controller.signal;
  return fetch(url, options).then(function (res) {
    clearTimeout(timer);
    return res;
  }, function (error) {
    clearTimeout(timer);
    if (! late) throw error;
    return fetch(url, { method: "POST", body: body });
  });
}

// Slatebox fork: while a release rolls out, old and new servers stand behind one address, and either may be asked. Only an
// answer of this page's own build is taken, for the modules' names are the same in every build and their text is not: the
// wrong text broke the page, and was kept in the browser's store under this build's versions, so it broke after every
// reload too. A server of another build refuses (409, server.js); one from before this names no build in its answer.
// Asked again (5 times), another server may answer. If none of this build does, the page is loaded again, whole, with
// Meteor's own reload, as after every release, so what waits to be saved is saved first.
// While it goes, all that waits for code waits with it: nothing says that the page stopped.
var leaving;

// A tab loads its page again by itself at most once in ten minutes, longer than a release takes, whoever asks: this, or
// Meteor as its live connection reaches a server of another build. Without a sticky cookie (a frame on another site) every
// request may reach the other build, and each page would send the next one off, on and on. The tab's storage holds when:
// where it is full, blocked or takes nothing without a word, once could not be told from always.
var ONCE_MS = 600000;
var born = Date.now();
var goes;
function mayGo() {
  try {
    var tab = sessionStorage, mark = "sb.whole", now = Date.now();
    if (goes || Math.abs(now - tab.getItem(mark)) >= ONCE_MS) {
      tab.setItem(mark, now);
      goes = goes || tab.getItem(mark) == now;
    }
  } catch (error) { /* no */ }
  return goes;
}

// Meteor asks everyone before it loads the page again. While the person would lose something by it, the page's own gate says
// no and asks again itself (sbMayReload, imports/api/client/release-reload.js: it comes after the page); 2 is the person's
// own press on Reload, which nothing holds. Where it has to wait for the ten minutes, the page stays as it is until it has been
// open for ten minutes. "sb:reload": words typed on /new are kept (new-shell.mjs, startWait.js). In development
// every change of the code loads the page again.
Meteor.startup(function () {
  // (the server loads this file too, and its Package.reload holds nothing)
  if (! Meteor.isClient || ! Meteor.isProduction || ! Package.reload) return;
  Package.reload.Reload._onMigrate(function (retry, options) {
    // (a sign-in that leaves for another site asks the same: that is no reload)
    if (options && options.immediateMigration) return [true];
    var may = global.sbMayReload ? global.sbMayReload(retry) : 1;
    if (! may) return [false];
    var left = born + ONCE_MS - Date.now();
    if (! mayGo() && may !== 2 && left > 0) {
      setTimeout(retry, left);
      return [false];
    }
    dispatchEvent(new Event("sb:reload"));
    return [true];
  });
});

function later(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function ask(url, body, build, again) {
  return post(url, body).then(function (res) {
    if (! res.ok && res.status !== 409) throw res;
    return res.json().then(function (tree) {
      if (! build) return tree;
      var field = dynamicVersions.BUILD_FIELD;
      if (tree && tree[field] === build) {
        delete tree[field];
        return tree;
      }
      if (again) {
        return later(300).then(function () { return ask(url, body, build, again - 1); });
      }
      if (leaving === undefined && Package.reload && mayGo()) {
        // (it waits for what is being saved; should it never come, the import fails as it did)
        leaving = 15000;
        Package.reload.Reload._reload();
      }
      return later(leaving).then(function () { leaving = 0; throw res; });
    });
  });
}

function fetchWithVersions(ids) {
  var tree = Object.create(null);
  var versions = Object.create(null);
  var missing;

  function addSource(id, source) {
    addToTree(tree, id, makeModuleFunction(id, source, ids[id].options));
  }

  function addMissing(id) {
    addToTree(missing = missing || Object.create(null), id, 1);
  }

  Object.keys(ids).forEach(function (id) {
    var version = dynamicVersions.get(id);
    if (version) {
      versions[id] = version;
    } else {
      addMissing(id);
    }
  });

  return cachedWithin(CACHE_MS, versions).then(function (sources) {
    Object.keys(sources).forEach(function (id) {
      var source = sources[id];
      if (source) {
        addSource(id, source);
      } else {
        addMissing(id);
      }
    });

    return missing && fetchMissing(missing).then(function (results) {
      var versionsAndSourcesById = Object.create(null);
      var flatResults = flattenModuleTree(results);

      Object.keys(flatResults).forEach(function (id) {
        var source = flatResults[id];
        addSource(id, source);

        var version = dynamicVersions.get(id);
        if (version) {
          versionsAndSourcesById[id] = {
            version: version,
            source: source
          };
        }
      });

      cache.setMany(versionsAndSourcesById);
    });

  }).then(function () {
    return tree;
  });
}

function flattenModuleTree(tree) {
  var parts = [""];
  var result = Object.create(null);

  function walk(t) {
    if (t && typeof t === "object") {
      Object.keys(t).forEach(function (key) {
        parts.push(key);
        walk(t[key]);
        parts.pop();
      });
    } else if (typeof t === "string") {
      result[parts.join("/")] = t;
    }
  }

  walk(tree);

  return result;
}

function makeModuleFunction(id, source, options) {
  // By calling (options && options.eval || eval) in a wrapper function,
  // we delay the cost of parsing and evaluating the module code until the
  // module is first imported.
  return function () {
    // If an options.eval function was provided in the second argument to
    // meteorInstall when this bundle was first installed, use that
    // function to parse and evaluate the dynamic module code in the scope
    // of the package. Otherwise fall back to indirect (global) eval.
    return (options && options.eval || eval)(
      // Wrap the function(require,exports,module){...} expression in
      // parentheses to force it to be parsed as an expression.
      "(" + source + ")\n//# sourceURL=" + id
    ).apply(this, arguments);
  };
}

var secretKey = null;
exports.setSecretKey = function (key) {
  secretKey = key;
};

var fetchURL = require("./common.js").fetchURL;

function fetchMissing(missingTree) {
  // If the hostname of the URL returned by Meteor.absoluteUrl differs
  // from location.host, then we'll be making a cross-origin request here,
  // but that's fine because the dynamic-import server sets appropriate
  // CORS headers to enable fetching dynamic modules from any
  // origin. Browsers that check CORS do so by sending an additional
  // preflight OPTIONS request, which may add latency to the first dynamic
  // import() request, so it's a good idea for ROOT_URL to match
  // location.host if possible, though not strictly necessary.

  var url = require("./urls.js").absolute(fetchURL);

  if (secretKey) {
    url += "key=" + secretKey;
  }

  var build = dynamicVersions.build();
  if (build) {
    url += "?build=" + build;
  }

  var bodies = require("./request-batches.js").makeRequestBodies(missingTree);
  var results = Object.create(null);
  // Bound concurrency as well as each request. The installer sees one merged
  // response only after all batches succeed, preserving normal cache behavior.
  return bodies.reduce(function (previous, body) {
    return previous.then(function () {
      return ask(url, body, build, 5);
    }).then(function (tree) {
      var flat = flattenModuleTree(tree);
      Object.keys(flat).forEach(function (id) {
        addToTree(results, id, flat[id]);
      });
    });
  }, Promise.resolve()).then(function () {
    return results;
  });
}

function addToTree(tree, id, value) {
  var parts = id.split("/");
  var lastIndex = parts.length - 1;
  parts.forEach(function (part, i) {
    if (part) {
      tree = tree[part] = tree[part] ||
        (i < lastIndex ? Object.create(null) : value);
    }
  });
}

function getNamespace(module, id) {
  var namespace;

  module.link(id, {
    "*": function (ns) {
      namespace = ns;
    }
  });

  // This helps with Babel interop, since we're not just returning the
  // module.exports object.
  Object.defineProperty(namespace, "__esModule", {
    value: true,
    enumerable: false
  });

  return namespace;
}
