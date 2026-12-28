// /.well-known/openai-apps-challenge (server/mcp/domain-challenge.mjs): ChatGPT's plugin review fetches
// the token OpenAI gives the listing, as plain text only. Unset or malformed, it is a 404 JSON, never
// the app's page (a 200 HTML page would fail the check).
// /.well-known/muse-challenge/<token>: the same for Meta's Muse connector portal, whose token names the address.
import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import { challengeToken, DOMAIN_CHALLENGE_PATHS, mountDomainChallenges } from "../web/app/server/mcp/domain-challenge.mjs";

const TOKEN = "oa_chal_0123456789abcdefABCDEF";

async function server(t, settings) {
  const app = express();
  mountDomainChallenges(app, { settings: () => settings });
  // Stands in for the app's own page, which Meteor serves after these routes.
  app.use((_req, res) => res.type("html").send("<!doctype html><p>app</p>"));
  const listening = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => listening.once("listening", resolve));
  t.after(() => new Promise((resolve) => listening.close(resolve)));
  return `http://127.0.0.1:${listening.address().port}`;
}

test("the token from settings.mcp.domainChallenges.openai, as plain text and nothing else", async (t) => {
  const base = await server(t, { mcp: { domainChallenges: { openai: `  ${TOKEN}\n` } } });
  const response = await fetch(base + DOMAIN_CHALLENGE_PATHS.openai, { redirect: "manual" });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/plain/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await response.text(), TOKEN);
  const head = await fetch(base + DOMAIN_CHALLENGE_PATHS.openai, { method: "HEAD" });
  assert.equal(head.status, 200);
});

test("Google's token, as the JSON document its Connected Console reads, and 404 JSON until it is set", async (t) => {
  assert.equal(DOMAIN_CHALLENGE_PATHS.google, "/.well-known/google-connected-apps");
  const base = await server(t, { mcp: { domainChallenges: { google: ` ${TOKEN} ` } } });
  const response = await fetch(base + DOMAIN_CHALLENGE_PATHS.google, { redirect: "manual" });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^application\/json/);
  assert.deepEqual(await response.json(), { verification_tokens: [TOKEN] });
  // one directory's token never answers for another
  assert.equal((await fetch(base + DOMAIN_CHALLENGE_PATHS.openai)).status, 404);
  const unset = await fetch((await server(t, { mcp: { domainChallenges: { openai: TOKEN, google: "" } } })) + DOMAIN_CHALLENGE_PATHS.google);
  assert.equal(unset.status, 404);
  assert.equal((await unset.json()).error, "not_found");
});

test("unset, malformed or below the path: 404 JSON, never the app's page", async (t) => {
  for (const settings of [{}, { mcp: {} }, { mcp: { domainChallenges: { openai: "" } } }, { mcp: { domainChallenges: { openai: "<script>x</script>" } } }, { mcp: { domainChallenges: { openai: 42 } } }]) {
    const base = await server(t, settings);
    const response = await fetch(base + DOMAIN_CHALLENGE_PATHS.openai);
    assert.equal(response.status, 404, JSON.stringify(settings));
    assert.match(response.headers.get("content-type"), /^application\/json/);
    assert.equal((await response.json()).error, "not_found");
  }
  const base = await server(t, { mcp: { domainChallenges: { openai: TOKEN } } });
  const below = await fetch(base + DOMAIN_CHALLENGE_PATHS.openai + "/more");
  assert.equal(below.status, 404);
  assert.doesNotMatch(await below.text(), /<p>app/);
});

test("only GET and HEAD", async (t) => {
  const base = await server(t, { mcp: { domainChallenges: { openai: TOKEN } } });
  const response = await fetch(base + DOMAIN_CHALLENGE_PATHS.openai, { method: "POST" });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, HEAD");
});

test("challengeToken refuses spaces, markup and very long values", () => {
  assert.equal(challengeToken({ mcp: { domainChallenges: { openai: TOKEN } } }, "openai"), TOKEN);
  assert.equal(challengeToken({ mcp: { domainChallenges: { openai: "two words" } } }, "openai"), null);
  assert.equal(challengeToken({ mcp: { domainChallenges: { openai: "a".repeat(513) } } }, "openai"), null);
  assert.equal(challengeToken({ mcp: { domainChallenges: { openai: TOKEN } } }, "other"), null);
  assert.equal(challengeToken(null, "openai"), null);
});

const MUSE = "0123456789abcdef".repeat(4);
const muse = (token) => ({ mcp: { domainChallenges: { muse: token } } });

test("Muse: the file at /.well-known/muse-challenge/<token> says muse-challenge=<token>, with no redirect", async (t) => {
  const base = await server(t, muse(` ${MUSE}\n`));
  const address = `${base}/.well-known/muse-challenge/${MUSE}`;
  const response = await fetch(address, { redirect: "manual" });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/plain/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(await response.text(), `muse-challenge=${MUSE}`);
  assert.equal((await fetch(address, { method: "HEAD" })).status, 200);
  const posted = await fetch(address, { method: "POST" });
  assert.equal(posted.status, 405);
  assert.equal(posted.headers.get("allow"), "GET, HEAD");
});

test("Muse: off until its setting exists, and only its own token's address answers", async (t) => {
  const other = "f".repeat(64);
  const asked = async (settings, path) => {
    const response = await fetch((await server(t, settings)) + "/.well-known/muse-challenge" + path);
    return { status: response.status, type: response.headers.get("content-type"), body: await response.text() };
  };
  for (const [settings, path] of [
    [{}, "/" + MUSE], [muse(""), "/" + MUSE], [muse("short"), "/short"], [muse("a/" + MUSE), "/a/" + MUSE], [muse("<b>" + MUSE), "/x"],
    [{ mcp: { domainChallenges: { openai: TOKEN } } }, "/" + TOKEN],
    [muse(MUSE), ""], [muse(MUSE), "/"], [muse(MUSE), "/" + other], [muse(MUSE), `/${MUSE}/more`], [muse(MUSE), "/" + MUSE.toUpperCase()],
  ]) {
    const { status, type, body } = await asked(settings, path);
    assert.equal(status, 404, JSON.stringify([settings, path]));
    assert.match(type, /^application\/json/);
    // a wrong guess never learns the token
    assert.ok(!body.includes(MUSE) && !body.includes("<p>app"));
  }
});

test("setting one directory's token leaves the other's address as it was", async (t) => {
  const base = await server(t, muse(MUSE));
  assert.equal((await fetch(base + DOMAIN_CHALLENGE_PATHS.openai)).status, 404);
  const both = await server(t, { mcp: { domainChallenges: { openai: TOKEN, muse: MUSE } } });
  assert.equal(await (await fetch(both + DOMAIN_CHALLENGE_PATHS.openai)).text(), TOKEN);
});
