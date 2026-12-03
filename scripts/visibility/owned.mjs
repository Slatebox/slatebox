// Owned signals: AI crawler hits (Cloudflare zone analytics), site referrers
// (Cloudflare Web Analytics), and prod sign-ups / visits by source (read-only
// mongosh). Every collector returns rows or { skipped: reason }; none throws
// the whole run down.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addDays } from './store.mjs';

export const BOTS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot',
  'PerplexityBot', 'Perplexity-User', 'Google-CloudVertexBot', 'Googlebot', 'bingbot', 'Applebot',
  'meta-externalagent', 'Amazonbot', 'Bytespider', 'CCBot', 'DuckAssistBot', 'MistralAI-User',
];
export const AI_BOTS = new Set(['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'PerplexityBot', 'Perplexity-User', 'Google-CloudVertexBot', 'meta-externalagent', 'Amazonbot', 'Bytespider', 'CCBot', 'DuckAssistBot', 'MistralAI-User']);
export const AI_REF_RE = /(chatgpt|openai|perplexity|claude\.ai|anthropic|gemini\.google|bard\.google|copilot|you\.com|phind|meta\.ai|grok|deepseek|mistral|duck\.ai)/i;
export const SEARCH_REF_RE = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|search\.brave|yandex|baidu)\./i;
export const WATCH_PATHS = ['/llms.txt', '/llms-full.txt', '/mcp', '/robots.txt', '/sitemap.xml', '/.well-known/mcp.json', '/openapi.json'];

async function cfGraphql(token, query, variables) {
  const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json().catch(() => ({}));
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join('; ').slice(0, 200));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return json.data;
}

async function zoneId(token, name) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(name)}`, { headers: { authorization: `Bearer ${token}` } });
  const json = await res.json().catch(() => ({}));
  return json?.result?.[0]?.id || null;
}

// Crawler hits per bot per host for one UTC day. Free plan keeps ~8 days, so
// the daily job snapshots yesterday and backfills what is still in range.
export async function collectCrawlers(env, day, { zone = 'slatebox.com' } = {}) {
  const token = env.CF_SLATEBOX_TOKEN;
  if (!token) return { skipped: 'no CF_SLATEBOX_TOKEN' };
  const zid = await zoneId(token, zone);
  if (!zid) return { skipped: `zone ${zone} not visible to token` };
  const q = `query($z:String!,$s:Time!,$e:Time!,$ua:String!){viewer{zones(filter:{zoneTag:$z}){httpRequestsAdaptiveGroups(limit:100,filter:{datetime_geq:$s,datetime_lt:$e,userAgent_like:$ua}){count dimensions{clientRequestHTTPHost}}}}}`;
  const s = `${day}T00:00:00Z`;
  const e = `${addDays(day, 1)}T00:00:00Z`;
  const rows = [];
  for (const bot of BOTS) {
    const data = await cfGraphql(token, q, { z: zid, s, e, ua: `%${bot}%` });
    const groups = data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups || [];
    const byHost = {};
    for (const g of groups) byHost[g.dimensions.clientRequestHTTPHost] = (byHost[g.dimensions.clientRequestHTTPHost] || 0) + g.count;
    rows.push({ day, bot, ai: AI_BOTS.has(bot), total: Object.values(byHost).reduce((a, b) => a + b, 0), byHost });
  }
  const pq = `query($z:String!,$s:Time!,$e:Time!,$p:[String!]){viewer{zones(filter:{zoneTag:$z}){httpRequestsAdaptiveGroups(limit:200,filter:{datetime_geq:$s,datetime_lt:$e,clientRequestPath_in:$p}){count dimensions{clientRequestHTTPHost clientRequestPath}}}}}`;
  let paths = [];
  try {
    const data = await cfGraphql(token, pq, { z: zid, s, e, p: WATCH_PATHS });
    paths = (data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups || []).map((g) => ({ day, host: g.dimensions.clientRequestHTTPHost, path: g.dimensions.clientRequestPath, count: g.count }));
  } catch (err) {
    paths = [{ day, error: err.message }];
  }
  return { rows, paths };
}

// Cloudflare Web Analytics page views by referrer host. Needs Account
// Analytics Read; CF_ANALYTICS_TOKEN if the owner adds one, else the wrangler
// login token on the Mac.
export function analyticsToken(env) {
  if (env.CF_ANALYTICS_TOKEN) return { token: env.CF_ANALYTICS_TOKEN, via: 'CF_ANALYTICS_TOKEN' };
  const f = path.join(os.homedir(), '.wrangler', 'config', 'default.toml');
  if (fs.existsSync(f)) {
    const m = fs.readFileSync(f, 'utf8').match(/^oauth_token\s*=\s*"([^"]+)"/m);
    if (m) return { token: m[1], via: 'wrangler-login' };
  }
  if (env.CF_SLATEBOX_TOKEN) return { token: env.CF_SLATEBOX_TOKEN, via: 'CF_SLATEBOX_TOKEN' };
  return null;
}

export async function collectRum(env, day) {
  const t = analyticsToken(env);
  const acct = env.CF_SLATEBOX_ACCOUNT_ID;
  if (!t || !acct) return { skipped: 'no analytics token or account id' };
  const q = `query($a:String!,$d:Date!){viewer{accounts(filter:{accountTag:$a}){rumPageloadEventsAdaptiveGroups(limit:500,filter:{date:$d}){count sum{visits} dimensions{refererHost requestHost}}}}}`;
  try {
    const data = await cfGraphql(t.token, q, { a: acct, d: day });
    const groups = data?.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups || [];
    const rows = groups.map((g) => ({ day, host: g.dimensions.requestHost, ref: g.dimensions.refererHost || '', pageviews: g.count, visits: g.sum?.visits || 0 }));
    const sum = (f) => rows.filter(f).reduce((a, r) => a + r.visits, 0);
    const site = (r) => !/^(app|test)\./.test(r.host);
    return {
      row: {
        day,
        via: t.via,
        visits: sum(() => true),
        siteVisits: sum(site),
        aiVisits: sum((r) => AI_REF_RE.test(r.ref)),
        searchVisits: sum((r) => SEARCH_REF_RE.test(r.ref)),
        byRef: Object.fromEntries(Object.entries(rows.reduce((m, r) => ((m[r.ref || '(direct)'] = (m[r.ref || '(direct)'] || 0) + r.visits), m), {})).sort((a, b) => b[1] - a[1]).slice(0, 40)),
        byHost: rows.reduce((m, r) => ((m[r.host] = (m[r.host] || 0) + r.visits), m), {}),
      },
    };
  } catch (err) {
    return { skipped: `rum: ${err.message}` };
  }
}

// Read-only prod counts. Runs where the roscoe-k8s kube context exists (the Mac).
export const MONGO_SCRIPT = (fromDay, toDay) => `
const from=${JSON.stringify(fromDay)}, to=${JSON.stringify(toDay)};
const out={};
const add=(d,k,s,n)=>{out[d]=out[d]||{visits:{},signups:{},guests:{},paid:0,signupSteps:{}}; out[d][k][s||'(none)']=(out[d][k][s||'(none)']||0)+n;};
db.growthEvents.aggregate([{$match:{day:{$gte:from,$lte:to},step:'visit'}},{$group:{_id:{d:'$day',s:'$source'},n:{$sum:1}}}]).forEach(x=>add(x._id.d,'visits',x._id.s,x.n));
db.growthEvents.aggregate([{$match:{day:{$gte:from,$lte:to},step:{$in:['signup','paid']}}},{$group:{_id:{d:'$day',s:'$source',st:'$step'},n:{$sum:1}}}]).forEach(x=>{ if(x._id.st==='paid'){add(x._id.d,'visits',null,0); out[x._id.d].paid+=x.n;} else add(x._id.d,'signupSteps',x._id.s,x.n); });
const s=new Date(from+'T00:00:00Z'), e=new Date(new Date(to+'T00:00:00Z').getTime()+864e5);
db.users.aggregate([{$match:{createdAt:{$gte:s,$lt:e}}},{$group:{_id:{d:{$dateToString:{format:'%Y-%m-%d',date:'$createdAt'}},a:{$eq:['$isAnonymous',true]},s:'$firstTouch.source'},n:{$sum:1}}}]).forEach(x=>add(x._id.d,x._id.a?'guests':'signups',x._id.s,x.n));
print('VISJSON'+JSON.stringify(out));
`;

export function summariseOwned(byDay) {
  const sum = (o, re) => Object.entries(o || {}).filter(([k]) => !re || re.test(k)).reduce((a, [, v]) => a + v, 0);
  return Object.entries(byDay).map(([day, d]) => ({
    day,
    visits: sum(d.visits),
    aiVisits: sum(d.visits, AI_REF_RE),
    searchVisits: sum(d.visits, SEARCH_REF_RE),
    signups: sum(d.signups),
    aiSignups: sum(d.signups, AI_REF_RE),
    guests: sum(d.guests),
    aiGuests: sum(d.guests, AI_REF_RE),
    paid: d.paid || 0,
    visitsBySource: d.visits,
    signupsBySource: d.signups,
    guestsBySource: d.guests,
  }));
}

export function collectProd(fromDay, toDay, { context = 'roscoe-k8s' } = {}) {
  try {
    execFileSync('kubectl', ['config', 'get-contexts', context], { stdio: 'ignore' });
  } catch {
    return { skipped: `no kube context ${context} here` };
  }
  try {
    const out = execFileSync(
      'kubectl',
      ['--context', context, '-n', 'slatebox', 'exec', '-i', 'mongo-0', '-c', 'mongo', '--', 'sh', '-c',
        'mongosh --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin slatebox --eval "$(cat)"'],
      { input: MONGO_SCRIPT(fromDay, toDay), timeout: 90000, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] },
    );
    const line = out.split('\n').find((l) => l.startsWith('VISJSON'));
    if (!line) return { skipped: 'mongosh returned no VISJSON line' };
    return { rows: summariseOwned(JSON.parse(line.slice(7))) };
  } catch (err) {
    return { skipped: `prod read failed: ${String(err.message).split('\n')[0].slice(0, 160)}` };
  }
}
