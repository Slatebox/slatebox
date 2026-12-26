"use strict";

// Slatebox: the versions of a build's dynamic modules, served once on request instead of inside
// every page's first download (package.js says why). Pure functions, so they are tested in Node
// (scripts/dynamic-versions-lazy.test.mjs); server.js wires them to the web server.
//
// Upstream, the build tool writes this tree into dynamic-versions.js (about 150 KB of paths and
// sha1 hashes for 2,300 modules, 47 KB brotli of the eager bundle). Here the server makes the same
// tree from the build's own manifest: each dynamic module with the hash of the bytes it serves.
// The client keys its IndexedDB copy of each module by that hash, so a changed module is fetched
// again and an unchanged one is read from the cache, as before.

const { createHash } = require("crypto");

const MOUNT_PATH = "/__meteor__/dynamic-import/versions";
const VERSIONS_PATH = MOUNT_PATH + "/";
// The field of __meteor_runtime_config__ that names the page's build's versions.
const CONFIG_FIELD = "dynamicImportVersions";
const KEY_PATTERN = /^[0-9a-f]{32}$/;

function addToTree(tree, path, value) {
  const parts = path.split("/").filter(Boolean);
  parts.forEach((part, i) => {
    if (i === parts.length - 1) {
      tree[part] = value;
    } else {
      if (!tree[part] || typeof tree[part] !== "object") tree[part] = {};
      tree = tree[part];
    }
  });
}

/** The tree of dynamic module versions of one build's manifest (program.json), as upstream's. */
function versionsTree(manifest) {
  const tree = {};
  (manifest || []).forEach(item => {
    if (item && item.type === "dynamic js" && typeof item.path === "string" &&
        item.path.startsWith("dynamic/") && typeof item.hash === "string") {
      addToTree(tree, item.path.slice("dynamic/".length), item.hash);
    }
  });
  return tree;
}

/** A build's versions: the JSON served and the key its URL carries (a hash of that JSON). */
function versionsOf(manifest) {
  const json = JSON.stringify(versionsTree(manifest));
  const key = createHash("sha256").update(json).digest("hex").slice(0, 32);
  return { json, key };
}

/**
 * The page's runtime config with the key of its build's versions, or null when it has it already.
 * decode/encode are WebApp.decodeRuntimeConfig and WebApp.encodeRuntimeConfig.
 */
function withVersionsKey(encodedConfig, key, decode, encode) {
  if (typeof encodedConfig !== "string" || !KEY_PATTERN.test(key)) return null;
  const config = decode(encodedConfig);
  if (!config || config[CONFIG_FIELD] === key) return null;
  config[CONFIG_FIELD] = key;
  return encode(config);
}

/** The key a versions request names (the rest of its path after VERSIONS_PATH), or null. */
function requestedKey(rest) {
  if (typeof rest !== "string") return null;
  const name = rest.split("?")[0].replace(/^\/+/, "").replace(/\.json$/, "");
  return KEY_PATTERN.test(name) ? name : null;
}

/**
 * The answer to GET VERSIONS_PATH<key>.json: the versions of the build with that key, cached for a
 * year (the key changes with any module). A key no running build has (a page from an earlier
 * deploy) gets 404, never cached: that page then keeps no module in its cache, so nothing is
 * stored under a version it does not have.
 */
function answer(method, rest, builds) {
  const cors = { "Access-Control-Allow-Origin": "*" };
  if (method !== "GET" && method !== "HEAD") {
    return { status: 405, headers: { ...cors, Allow: "GET, HEAD", "Cache-Control": "no-store" }, body: "" };
  }
  const key = requestedKey(rest);
  const build = key && builds.find(b => b.key === key);
  if (!build) {
    return { status: 404, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }, body: "null" };
  }
  return {
    status: 200,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=31536000, immutable" },
    body: build.json,
    key,
  };
}

/**
 * Which of the running builds a page's request for modules names (?build=<key>). `refused`: none of them, so the request
 * gets no modules at all (a page of another build, while a release rolls out). Neither: it names none (a page from before
 * pages named theirs), and is answered as ever.
 */
function askedOf(name, builds) {
  if (name === undefined) return {};
  const build = builds.find(b => b.key === name);
  return build ? { build } : { refused: true };
}

/** Whether a request takes brotli (an Accept-Encoding naming br without q=0). */
function acceptsBrotli(header) {
  if (typeof header !== "string") return false;
  return header.split(",").some(part => {
    const [name, ...params] = part.trim().toLowerCase().split(";");
    if (name.trim() !== "br") return false;
    const q = params.map(p => p.trim()).find(p => p.startsWith("q="));
    return !q || Number(q.slice(2)) > 0;
  });
}

module.exports = {
  MOUNT_PATH,
  VERSIONS_PATH,
  acceptsBrotli,
  CONFIG_FIELD,
  KEY_PATTERN,
  versionsTree,
  versionsOf,
  withVersionsKey,
  requestedKey,
  askedOf,
  answer,
};
