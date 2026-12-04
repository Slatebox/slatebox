#!/usr/bin/env node
// Daily visibility scoreboard run. Idempotent per UTC date: re-running a date
// only fills what is missing (failed calls, skipped collectors) and appends a
// summary row only when it changed.
//
//   node scripts/visibility/run.mjs --data ~/slatebox-visibility [--date YYYY-MM-DD]
//        [--steps regrade,aeo,serp,crawlers,rum,prod,inbox,score,report] [--engines gemini,openai,anthropic]
//        [--max-usd 1] [--full] [--limit N] [--backfill 7] [--dry]
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ask, ENGINES, estimateCallUsd } from './engines.mjs';
import { gradeWithHosts, GRADER_VERSION } from './grade.mjs';
import { serpRank, SERP_OWNER_STEP } from './serp.mjs';
import { collectCrawlers, collectRum, collectProd } from './owned.mjs';
import { dailyRows, WINDOW } from './score.mjs';
import { writeReport } from './report.mjs';
import { readJsonl, appendJsonl, latestBy, addDays, utcDay, FILES } from './store.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);

export const USAGE = `usage: node scripts/visibility/run.mjs [--data ~/slatebox-visibility] [--date YYYY-MM-DD]
       [--steps regrade,aeo,serp,crawlers,rum,prod,inbox,score,report] [--engines gemini,openai,anthropic]
       [--max-usd 1] [--full] [--limit N] [--backfill 7] [--dry]
  --dry   AEO step lists the questions it would ask, no engine calls (other steps still run: add --steps aeo)
  --help  print this and exit (no run)`;

export function parseArgs(argv) {
  const a = { data: path.join(os.homedir(), 'slatebox-visibility'), date: utcDay(), steps: 'regrade,aeo,serp,crawlers,rum,prod,inbox,score,report', engines: 'gemini,openai,anthropic', maxUsd: 1, full: false, limit: 0, backfill: 7, dry: false };
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === '--data') a.data = v();
    else if (k === '--date') a.date = v();
    else if (k === '--steps') a.steps = v();
    else if (k === '--engines') a.engines = v();
    else if (k === '--max-usd') a.maxUsd = +v();
    else if (k === '--full') a.full = true;
    else if (k === '--limit') a.limit = +v();
    else if (k === '--backfill') a.backfill = +v();
    else if (k === '--dry') a.dry = true;
    else if (k === '--help' || k === '-h') a.help = true;
    // An unknown flag must not fall through into a full run (paid engine calls, ledger writes).
    else throw new Error(`unknown option ${k}\n${USAGE}`);
  }
  a.steps = new Set(a.steps.split(','));
  a.engines = a.engines.split(',').filter((e) => ENGINES[e]);
  return a;
}

function latestPanelFile(dir = here) {
  const files = fs.readdirSync(dir).filter((f) => /^panel\.v\d+\.json$/.test(f));
  return path.join(dir, files.sort((x, y) => +x.match(/\d+/)[0] - +y.match(/\d+/)[0]).pop());
}

export function loadPanel(dir = here) {
  const file = latestPanelFile(dir);
  const bytes = fs.readFileSync(file);
  const panel = JSON.parse(bytes.toString('utf8'));
  Object.defineProperty(panel, 'sha256', { value: crypto.createHash('sha256').update(bytes).digest('hex'), enumerable: false });
  return panel;
}

// A published panel version must never change under the time series. The data
// folder keeps the hash each version had the first time it ran; a later run
// with the same version number but different bytes stops before any call or
// score (copy to panel.v<N+1>.json instead).
export function checkPanelLedger(dataDir, panel) {
  const file = path.join(dataDir, 'panels.jsonl');
  const seen = readJsonl(file).find((r) => r.panelVersion === panel.panelVersion);
  if (!seen) {
    appendJsonl(file, [{ panelVersion: panel.panelVersion, sha256: panel.sha256, queries: panel.queries.length, at: new Date().toISOString() }]);
    return;
  }
  if (seen.sha256 !== panel.sha256) throw new Error(`panel v${panel.panelVersion} changed since ${seen.at} (sha ${seen.sha256.slice(0, 12)} -> ${panel.sha256.slice(0, 12)}); never edit a published panel, copy it to v${panel.panelVersion + 1}`);
}

// Which queries an engine answers on a date: a stable third of the panel, so
// the whole panel is covered every WINDOW days for about a third of the cost.
export function sliceFor(queries, day, slices = WINDOW) {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 864e5) % slices;
  return queries.filter((_, i) => i % slices === n);
}

// .env loader: names only ever touch process.env, values are never printed.
export function loadEnvFiles(files) {
  for (const f of files) {
    if (!f || !fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]]) continue;
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

function lock(dir) {
  const f = path.join(dir, '.run.lock');
  try {
    const st = fs.statSync(f);
    if (Date.now() - st.mtimeMs > 3 * 3600e3) fs.rmSync(f);
  } catch {}
  try {
    fs.writeFileSync(f, String(process.pid), { flag: 'wx' });
  } catch {
    return null;
  }
  return () => fs.rmSync(f, { force: true });
}

// Key-order-insensitive equality, ignoring `at` (mongo group order varies).
const stable = (v) => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v);
export const same = (a, b) => {
  const strip = ({ at, ...r }) => r;
  return !!a && !!b && JSON.stringify(stable(strip(a))) === JSON.stringify(stable(strip(b)));
};

async function stepAeo(args, panel, F, log) {
  const existing = readJsonl(F.queries);
  const done = new Set(existing.filter((r) => r.date === args.date && !r.error).map((r) => `${r.engine}|${r.queryId}`));
  // Re-graded rows repeat a call's cost; count each call once (keep every errored attempt? they cost 0).
  let spent = latestBy(existing.filter((r) => r.date === args.date && !r.error), (r) => `${r.engine}|${r.queryId}`).reduce((a, r) => a + (r.costUsd || 0), 0);
  let qs = args.full ? panel.queries : sliceFor(panel.queries, args.date);
  if (args.limit) qs = qs.slice(0, args.limit);
  let calls = 0;
  let capped = false;
  const engines = args.engines.filter((e) => process.env[ENGINES[e].keyEnv]);
  for (const e of args.engines) if (!engines.includes(e)) log(`aeo: ${e} skipped, no ${ENGINES[e].keyEnv}`);
  for (const q of qs) {
    const todo = engines.filter((e) => !done.has(`${e}|${q.id}`));
    if (!todo.length) continue;
    const est = todo.reduce((a, e) => a + estimateCallUsd(e), 0);
    if (spent + est > args.maxUsd) {
      capped = true;
      log(`aeo: cost cap $${args.maxUsd} reached at $${spent.toFixed(3)}; stopping`);
      break;
    }
    if (args.dry) {
      log(`aeo dry: ${todo.join(',')} <- ${q.q}`);
      continue;
    }
    const results = await Promise.all(todo.map(async (engine) => {
      const at = new Date().toISOString();
      try {
        const ans = await ask(engine, q.q);
        const g = gradeWithHosts(ans, q);
        return {
          row: { date: args.date, at, panelVersion: panel.panelVersion, engine, model: ans.model, queryId: q.id, group: q.group, q: q.q, ...g, graderVersion: GRADER_VERSION, usage: ans.usage, costUsd: ans.costUsd },
          raw: { date: args.date, at, engine, model: ans.model, queryId: q.id, q: q.q, text: ans.text, citations: ans.citations, usage: ans.usage },
        };
      } catch (err) {
        return { row: { date: args.date, at, panelVersion: panel.panelVersion, engine, queryId: q.id, group: q.group, q: q.q, error: String(err.message).slice(0, 200), costUsd: 0 } };
      }
    }));
    for (const r of results) {
      appendJsonl(F.queries, [r.row]);
      if (r.raw) appendJsonl(F.raw(args.date, r.row.engine), [r.raw]);
      spent += r.row.costUsd || 0;
      calls += 1;
      if (r.row.error) log(`aeo: ${r.row.engine} ${q.id} error ${r.row.error}`);
    }
  }
  log(`aeo: ${calls} calls, day spend $${spent.toFixed(3)}${capped ? ' (capped)' : ''}`);
}

// Re-grade stored raw answers with the current grader (all dates, or --date
// with --only-date). Appends a corrected row only where the grade changed; cost
// and usage carry over from the original row.
export function stepRegrade(args, panel, F, log = () => {}) {
  const rows = latestBy(readJsonl(F.queries).filter((r) => !r.error), (r) => `${r.date}|${r.engine}|${r.queryId}`);
  const byKey = new Map(rows.map((r) => [`${r.date}|${r.engine}|${r.queryId}`, r]));
  const rawDir = path.join(args.data, 'raw');
  const at = new Date().toISOString();
  const fresh = [];
  for (const day of fs.existsSync(rawDir) ? fs.readdirSync(rawDir).sort() : []) {
    for (const f of fs.readdirSync(path.join(rawDir, day))) {
      for (const raw of latestBy(readJsonl(path.join(rawDir, day, f)), (r) => r.queryId)) {
        const prev = byKey.get(`${raw.date}|${raw.engine}|${raw.queryId}`);
        if (!prev) continue;
        const g = gradeWithHosts(raw, { id: prev.queryId, group: prev.group });
        const next = { ...prev, ...g, graderVersion: GRADER_VERSION, at };
        if (!same(next, prev)) fresh.push(next);
      }
    }
  }
  appendJsonl(F.queries, fresh);
  log(`regrade: ${fresh.length} rows re-graded (grader v${GRADER_VERSION})`);
}

async function stepSerp(args, panel, F, log) {
  if (!process.env.BRAVE_SEARCH_API_KEY) {
    log('serp: n/a (no BRAVE_SEARCH_API_KEY)');
    return;
  }
  const done = new Set(readJsonl(F.serp).filter((r) => r.date === args.date && r.status === 'ok').map((r) => r.queryId));
  // Free plan is 2,000 queries a month: 40 queries x up to 3 pages a day fits only if pages stop early, so one slice a day.
  const qs = args.full ? panel.queries : sliceFor(panel.queries, args.date);
  for (const q of qs) {
    if (done.has(q.id) || args.dry) continue;
    const r = await serpRank(process.env, q.q);
    appendJsonl(F.serp, [{ date: args.date, at: new Date().toISOString(), panelVersion: panel.panelVersion, queryId: q.id, group: q.group, q: q.q, ...r }]);
    await new Promise((res) => setTimeout(res, 1100));
  }
  log(`serp: ${qs.length} queries checked`);
}

async function stepCrawlers(args, F, log) {
  const have = new Set(readJsonl(F.crawlers).map((r) => r.day));
  for (let i = args.backfill; i >= 1; i -= 1) {
    const day = addDays(args.date, -i);
    if (have.has(day)) continue;
    try {
      const r = await collectCrawlers(process.env, day);
      if (r.skipped) {
        log(`crawlers: skipped (${r.skipped})`);
        return;
      }
      const at = new Date().toISOString();
      appendJsonl(F.crawlers, r.rows.map((x) => ({ ...x, at })));
      appendJsonl(F.paths, r.paths.map((x) => ({ ...x, at })));
      log(`crawlers: ${day} ${r.rows.filter((x) => x.ai).reduce((a, x) => a + x.total, 0)} AI-bot hits`);
    } catch (err) {
      log(`crawlers: ${day} failed (${err.message})`);
    }
  }
}

async function stepRum(args, F, log) {
  const have = new Set(readJsonl(F.rum).map((r) => r.day));
  for (let i = args.backfill; i >= 1; i -= 1) {
    const day = addDays(args.date, -i);
    if (have.has(day)) continue;
    const r = await collectRum(process.env, day);
    if (r.skipped) {
      log(`rum: skipped (${r.skipped})`);
      return;
    }
    appendJsonl(F.rum, [{ ...r.row, at: new Date().toISOString() }]);
    log(`rum: ${day} ${r.row.siteVisits} site visits, ${r.row.aiVisits} from AI assistants`);
  }
}

function stepProd(args, F, log) {
  const r = collectProd(addDays(args.date, -Math.max(args.backfill, 1)), addDays(args.date, -1));
  if (r.skipped) {
    log(`prod: skipped (${r.skipped})`);
    return;
  }
  const latest = new Map(latestBy(readJsonl(F.owned), (x) => x.day).map((x) => [x.day, x]));
  const at = new Date().toISOString();
  const fresh = r.rows.map((x) => ({ ...x, at })).filter((x) => !same(x, latest.get(x.day)));
  appendJsonl(F.owned, fresh);
  log(`prod: ${fresh.length} day rows updated`);
}

// Rows collected elsewhere (the Mac holds the prod kube context and the Web
// Analytics login) arrive as full JSONL files in <data>/inbox/; merge the ones
// that are new or changed for their day.
export function stepInbox(args, F, log = () => {}) {
  const inbox = path.join(args.data, 'inbox');
  for (const [name, file] of [['owned.jsonl', F.owned], ['rum.jsonl', F.rum]]) {
    const src = path.join(inbox, name);
    if (!fs.existsSync(src)) continue;
    const latest = new Map(latestBy(readJsonl(file), (x) => x.day).map((x) => [x.day, x]));
    const fresh = latestBy(readJsonl(src), (x) => x.day).filter((x) => !same(x, latest.get(x.day)) && String(x.at || '') > String(latest.get(x.day)?.at || ''));
    appendJsonl(file, fresh);
    log(`inbox: ${name} ${fresh.length} day rows merged`);
  }
}

export function stepScore(args, panel, F, log = () => {}) {
  const ownedDay = addDays(args.date, -1);
  const prod = latestBy(readJsonl(F.owned), (x) => x.day).find((x) => x.day === ownedDay);
  const rum = latestBy(readJsonl(F.rum), (x) => x.day).find((x) => x.day === ownedDay);
  const owned = prod || rum ? { day: ownedDay, aiVisits: prod?.aiVisits ?? 0, rumAiVisits: rum?.aiVisits ?? 0, signups: prod ? prod.signups : null } : null;
  const queryRows = readJsonl(F.queries);
  const rows = dailyRows(queryRows, args.date, { panelVersion: panel.panelVersion, panelSize: panel.queries.length, serp: readJsonl(F.serp), owned });
  const latest = new Map(latestBy(readJsonl(F.daily), (r) => `${r.date}|${r.panelVersion}|${r.engine}|${r.group}`).map((r) => [`${r.date}|${r.panelVersion}|${r.engine}|${r.group}`, r]));
  const at = new Date().toISOString();
  const norm = (r) => JSON.parse(JSON.stringify(r));
  const fresh = rows.map((r) => norm({ ...r, at })).filter((r) => !same(r, latest.get(`${r.date}|${r.panelVersion}|${r.engine}|${r.group}`)));
  appendJsonl(F.daily, fresh);
  const dayRows = latestBy(queryRows.filter((r) => r.date === args.date), (r) => `${r.engine}|${r.queryId}|${r.error ? r.at : ''}`);
  const run = { date: args.date, calls: dayRows.filter((r) => !r.error).length, errors: dayRows.filter((r) => r.error).length, costUsd: +dayRows.reduce((a, r) => a + (r.costUsd || 0), 0).toFixed(4) };
  const prevRun = latestBy(readJsonl(F.runs), (r) => r.date).find((r) => r.date === args.date);
  if (!same({ ...run, at }, prevRun)) appendJsonl(F.runs, [{ ...run, at }]);
  const all = rows.filter((r) => r.group === 'all');
  for (const r of all) log(`score: ${r.engine} mention ${r.mentionRate} cited ${r.citationRate} rank ${r.avgRank} n=${r.n}`);
  return rows;
}

export function ownerSteps(env = process.env) {
  const s = [];
  if (!env.BRAVE_SEARCH_API_KEY) s.push(`Search rank (SERP): ${SERP_OWNER_STEP}.`);
  s.push('Google Search Console: https://search.google.com/search-console/users?resource_id=sc-domain:slatebox.com, Add user, permission Restricted, for the reader you choose; or export Performance > Search results as CSV weekly into the data folder.');
  if (!env.BING_WEBMASTER_API_KEY) s.push('Bing Webmaster Tools: https://www.bing.com/webmasters, Import from Google Search Console, then Settings > API access > generate a key, put it in .env as BING_WEBMASTER_API_KEY.');
  if (!env.CF_ANALYTICS_TOKEN) s.push('Cloudflare Web Analytics from the build box: https://dash.cloudflare.com/profile/api-tokens, edit the CF_SLATEBOX_TOKEN token and add Account > Account Analytics > Read (until then site referrers come from the Mac). Also exclude app. and test.slatebox.com from the slatebox.com Web Analytics site.');
  if (!env.PERPLEXITY_API_KEY) s.push('Optional, Perplexity as a 4th engine: https://www.perplexity.ai/account/api, create an API key (about $5 credit), put it in .env as PERPLEXITY_API_KEY.');
  return s;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
    return;
  }
  fs.mkdirSync(args.data, { recursive: true });
  loadEnvFiles([path.join(args.data, '.env'), process.env.VIS_ENV_FILE]);
  const logLines = [];
  const log = (m) => {
    const line = `${new Date().toISOString()} ${m}`;
    logLines.push(line);
    console.log(line);
  };
  const unlock = lock(args.data);
  if (!unlock) {
    log('another run holds the lock; exiting');
    process.exit(0);
  }
  try {
    const panel = loadPanel();
    checkPanelLedger(args.data, panel);
    const F = FILES(args.data);
    log(`run ${args.date} panel v${panel.panelVersion} steps=${[...args.steps].join(',')} cap=$${args.maxUsd} host=${os.hostname()}`);
    if (args.steps.has('regrade')) stepRegrade(args, panel, F, log);
    if (args.steps.has('aeo')) await stepAeo(args, panel, F, log);
    if (args.steps.has('serp')) await stepSerp(args, panel, F, log);
    if (args.steps.has('crawlers')) await stepCrawlers(args, F, log);
    if (args.steps.has('rum')) await stepRum(args, F, log);
    if (args.steps.has('prod')) stepProd(args, F, log);
    if (args.steps.has('inbox')) stepInbox(args, F, log);
    if (args.steps.has('score')) stepScore(args, panel, F, log);
    if (args.steps.has('report')) log(`report: ${writeReport(args.data, { panel, ownerSteps: ownerSteps() })}`);
  } finally {
    fs.appendFileSync(path.join(args.data, 'run.log'), logLines.join('\n') + '\n');
    unlock();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
