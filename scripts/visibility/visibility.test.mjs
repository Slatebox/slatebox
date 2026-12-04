// Parser + grader + scorer tests for the visibility scoreboard (fixtures, no network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseGemini, parseOpenAI, parseAnthropic, costUsd } from './engines.mjs';
import { grade, gradeWithHosts, namedProducts } from './grade.mjs';
import crypto from 'node:crypto';
import { dailyRows, windowRows, climbers } from './score.mjs';
import { summariseOwned, AI_REF_RE } from './owned.mjs';
import { bestPosition } from './serp.mjs';
import { parseArgs, USAGE, sliceFor, loadPanel, checkPanelLedger, stepScore, stepRegrade, same } from './run.mjs';
import { buildReport, niceMax } from './report.mjs';
import { appendJsonl, readJsonl, latestBy, FILES } from './store.mjs';

const fx = (n) => JSON.parse(fs.readFileSync(new URL(`fixtures/${n}.json`, import.meta.url), 'utf8'));
const Q = { id: 'ca-open-source-whiteboard-with-ai-agents', group: 'category', q: 'open source whiteboard with AI agents' };

test('panel v1 is frozen: 40 unique queries in the four groups', () => {
  const p = loadPanel();
  assert.equal(p.panelVersion, 1);
  assert.equal(p.queries.length, 40);
  assert.equal(new Set(p.queries.map((q) => q.id)).size, 40);
  assert.deepEqual([...new Set(p.queries.map((q) => q.group))].sort(), ['agent', 'brand', 'category', 'education']);
  for (const must of ['what is Slatebox', 'free Miro alternative', 'whiteboard MCP server', 'live polls by QR code free']) assert.ok(p.queries.some((q) => q.q === must), must);
});

test('panel v1 bytes are pinned (a silent edit fails here and at run time)', () => {
  const bytes = fs.readFileSync(new URL('panel.v1.json', import.meta.url));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), 'ec65abbca1527ef47d9f392d5a665dc455135da9b90f1f05d2483647bd979cc5');
});

test('panel ledger records a version once and refuses changed bytes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vis-ledger-'));
  const p = loadPanel();
  checkPanelLedger(dir, p);
  checkPanelLedger(dir, p);
  assert.equal(readJsonl(path.join(dir, 'panels.jsonl')).length, 1);
  const edited = { ...p, queries: p.queries.slice(1) };
  Object.defineProperty(edited, 'sha256', { value: 'f'.repeat(64) });
  assert.throws(() => checkPanelLedger(dir, edited), /panel v1 changed/);
});

test('slices cover the panel exactly once every 3 days', () => {
  const p = loadPanel();
  const ids = ['2026-12-03', '2026-12-04', '2026-12-05'].flatMap((d) => sliceFor(p.queries, d).map((q) => q.id));
  assert.equal(ids.length, 40);
  assert.equal(new Set(ids).size, 40);
});

test('gemini parser reads text, grounding hosts and search count', () => {
  const a = parseGemini(fx('gemini'));
  assert.match(a.text, /Slatebox/);
  assert.equal(a.citations.length, 2);
  assert.equal(a.usage.searches, 2);
  const g = gradeWithHosts(a, Q);
  assert.equal(g.mentioned, true);
  assert.equal(g.rank, 3); // Excalidraw, tldraw, then Slatebox
  assert.equal(g.citedSlatebox, true); // from the grounding title
  assert.equal(g.flags.saysOpenSource, true);
  assert.equal(g.flags.saysFree, true);
  assert.equal(g.correct, true);
  assert.ok(g.competitors.includes('Miro'));
});

test('openai parser reads url_citation annotations; stale $8 pricing is flagged', () => {
  const a = parseOpenAI(fx('openai'));
  assert.equal(a.usage.searches, 1);
  const g = grade(a, Q);
  assert.equal(g.mentioned, true);
  assert.equal(g.rank, 2);
  assert.deepEqual(g.slateboxUrls, ['https://slatebox.com/?utm_source=openai']);
  assert.equal(g.flags.stalePricing, true);
  assert.equal(g.correct, false);
});

test('anthropic parser joins text blocks and collects result + citation urls', () => {
  const a = parseAnthropic(fx('anthropic'));
  assert.match(a.text, /tldraw/);
  assert.equal(a.usage.searches, 2);
  const g = grade(a, Q);
  assert.equal(g.mentioned, false);
  assert.equal(g.rank, null);
  assert.equal(g.correct, null);
  assert.deepEqual(g.competitors, ['tldraw', 'Excalidraw', 'Mural', 'Lucidspark']);
});

test('grader: links and URLs do not count as prose mentions; aliases and closed-source claims do', () => {
  assert.deepEqual(namedProducts('See [comparison](https://miro.com/vs) and https://mural.co').map((p) => p.name), []);
  const g = grade({ text: 'SlateBox is a proprietary tool with no free plan.' }, Q);
  assert.equal(g.mentioned, true);
  assert.equal(g.flags.saysClosed, true);
  assert.equal(g.flags.saysPaidOnly, true);
  assert.equal(g.correct, false);
  // "Slate" alone or "Canvas" is not Slatebox / Canva.
  const h = grade({ text: 'Use Slate or Canvas for this.' }, Q);
  assert.equal(h.mentioned, false);
  assert.deepEqual(h.competitors, []);
});

test('grader: a reported outdated claim is not a claim by the engine', () => {
  const text = 'Mostly yes. Slatebox Cloud is free for everyone and the code is MIT licensed.\n\nOne says Slatebox is a paid product with no free plan, while others describe a free tier.';
  const g = grade({ text }, Q);
  assert.equal(g.flags.saysPaidOnly, false);
  assert.equal(g.flags.saysFree, true);
  assert.equal(g.flags.saysOpenSource, true);
  assert.equal(g.correct, true);
});

test('grader: on a brand query, stale pricing in a sentence without the name is still caught', () => {
  // Real Gemini answer to "is Slatebox free" (2026-12-03), shortened.
  const text = '**Yes, Slatebox is free to use, but it operates on a freemium model.**\n\n* **Paid Plans (Solo-Pro / Team-Pro):** If you need heavier usage, they offer paid subscription tiers starting around $6 to $8 per month.';
  const brand = grade({ text }, { id: 'br-is-slatebox-free', group: 'brand' });
  assert.equal(brand.flags.stalePricing, true);
  assert.equal(brand.correct, false);
  // Outside brand queries, a sentence about another product is not about Slatebox.
  const cat = grade({ text: 'Slatebox is free and open source.\nMiro is proprietary and starts at $8 per user.' }, Q);
  assert.equal(cat.correct, true);
  // On a brand query, a sentence naming another product is still not judged.
  const br2 = grade({ text: 'Slatebox is free and open source.\nMiro is proprietary.' }, { id: 'b', group: 'brand' });
  assert.equal(br2.correct, true);
});

test('grader: an Anthropic search result is retrieved, not cited', () => {
  const ans = { text: 'Try Excalidraw.', citations: [{ url: 'https://slatebox.com/', title: 'Slatebox', source: 'result' }] };
  const g = gradeWithHosts(ans, Q);
  assert.equal(g.citedSlatebox, false);
  assert.equal(g.retrievedSlatebox, true);
  const h = gradeWithHosts({ text: 'Try Slatebox.', citations: [{ url: 'https://slatebox.com/plans/', title: 'Plans' }] }, Q);
  assert.equal(h.citedSlatebox, true);
});

test('cost estimate uses tokens plus per-search fee', () => {
  assert.equal(costUsd('openai', { inputTokens: 1e6, outputTokens: 0, searches: 1 }), 0.76);
});

test('scorer: window keeps the latest answer per engine+query and rates are computed', () => {
  const rows = [
    { date: '2026-12-01', panelVersion: 1, engine: 'gemini', queryId: 'a', group: 'brand', q: 'a', mentioned: false, rank: null, citedSlatebox: false, correct: null, costUsd: 0.01 },
    { date: '2026-12-03', panelVersion: 1, engine: 'gemini', queryId: 'a', group: 'brand', q: 'a', mentioned: true, rank: 1, citedSlatebox: true, correct: true, costUsd: 0.01 },
    { date: '2026-12-03', panelVersion: 1, engine: 'gemini', queryId: 'b', group: 'category', q: 'b', mentioned: true, rank: 3, citedSlatebox: false, correct: false, costUsd: 0.01 },
    { date: '2026-12-02', panelVersion: 1, engine: 'openai', queryId: 'b', group: 'category', q: 'b', mentioned: false, rank: null, citedSlatebox: false, correct: null, costUsd: 0.02 },
    { date: '2026-11-20', panelVersion: 1, engine: 'openai', queryId: 'a', group: 'brand', q: 'a', mentioned: true, rank: 1, citedSlatebox: true, correct: true, costUsd: 0.02 },
    { date: '2026-12-03', panelVersion: 1, engine: 'openai', queryId: 'c', group: 'brand', q: 'c', error: '500', costUsd: 0 },
  ];
  assert.equal(windowRows(rows, '2026-12-03', { panelVersion: 1 }).length, 3);
  const d = dailyRows(rows, '2026-12-03', { panelVersion: 1, panelSize: 4, owned: { day: '2026-12-02', aiVisits: 2, rumAiVisits: 1, signups: 5 } });
  const gem = d.find((r) => r.engine === 'gemini' && r.group === 'all');
  assert.equal(gem.mentionRate, 1);
  assert.equal(gem.avgRank, 2);
  assert.equal(gem.citationRate, 0.5);
  assert.equal(gem.correctRate, 0.5);
  assert.equal(gem.coverage, 0.5);
  assert.equal(gem.aiReferrals, 3);
  assert.equal(gem.signups, 5);
  assert.equal(gem.serpTop10, null);
  const all = d.find((r) => r.engine === 'all' && r.group === 'all');
  assert.equal(all.n, 3);
  assert.equal(all.mentionRate, 0.667);
  const cl = climbers(rows, '2026-12-03', { panelVersion: 1 });
  assert.equal(cl.base, '2026-11-26'); // 7 days back; data exists on or before it
});

test('serp best position finds the first slatebox host', () => {
  assert.deepEqual(bestPosition([{ url: 'https://miro.com' }, { url: 'https://docs.slatebox.com/x' }]), { position: 2, url: 'https://docs.slatebox.com/x' });
  assert.deepEqual(bestPosition([{ url: 'https://notslatebox.com' }]), { position: null, url: null });
});

test('owned summary splits AI and search sources', () => {
  const [r] = summariseOwned({ '2026-12-02': { visits: { 'chatgpt.com': 3, direct: 10, 'www.google.com': 2 }, signups: { 'perplexity.ai': 1, direct: 1 }, guests: { 'claude.ai': 2 }, paid: 0 } });
  assert.equal(r.visits, 15);
  assert.equal(r.aiVisits, 3);
  assert.equal(r.searchVisits, 2);
  assert.equal(r.aiSignups, 1);
  assert.equal(r.aiGuests, 2);
  assert.ok(AI_REF_RE.test('copilot.microsoft.com'));
});

test('score step is idempotent per date and the report renders', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vis-'));
  try {
    const F = FILES(dir);
    const panel = loadPanel();
    const a = parseOpenAI(fx('openai'));
    appendJsonl(F.queries, [{ date: '2026-12-03', panelVersion: 1, engine: 'openai', q: Q.q, ...gradeWithHosts(a, Q), costUsd: 0.02 }]);
    appendJsonl(F.owned, [{ day: '2026-12-02', aiVisits: 1, signups: 2, aiSignups: 0, at: 'x' }]);
    stepScore({ date: '2026-12-03' }, panel, F);
    const n1 = readJsonl(F.daily).length;
    stepScore({ date: '2026-12-03' }, panel, F);
    assert.equal(readJsonl(F.daily).length, n1, 'second run appends nothing');
    assert.equal(latestBy(readJsonl(F.runs), (r) => r.date).length, 1);
    const html = buildReport(dir, { panel, ownerSteps: ['step one'] });
    assert.match(html, /<!DOCTYPE html>/);
    assert.match(html, /Mention rate by engine/);
    assert.match(html, /Search rank: n\/a/);
    assert.match(html, /step one/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('regrade re-grades stored raw answers once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vis-'));
  try {
    const F = FILES(dir);
    const text = 'Slatebox is free and open source.';
    appendJsonl(F.queries, [{ date: '2026-12-03', at: '2026-12-03T10:00:00Z', panelVersion: 1, engine: 'gemini', queryId: 'x', group: 'brand', q: 'x', mentioned: false, costUsd: 0.01 }]);
    appendJsonl(F.raw('2026-12-03', 'gemini'), [{ date: '2026-12-03', engine: 'gemini', queryId: 'x', text, citations: [] }]);
    stepRegrade({ data: dir }, loadPanel(), F);
    stepRegrade({ data: dir }, loadPanel(), F);
    const rows = readJsonl(F.queries);
    assert.equal(rows.length, 2);
    assert.equal(rows[1].mentioned, true);
    assert.equal(rows[1].costUsd, 0.01);
    stepScore({ date: '2026-12-03' }, loadPanel(), F);
    const run = readJsonl(F.runs).pop();
    assert.equal(run.calls, 1, 'a re-graded call is still one call');
    assert.equal(run.costUsd, 0.01, 'and is paid for once');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('row equality ignores key order and the at stamp', () => {
  assert.equal(same({ day: 'd', by: { a: 1, b: 2 }, at: '1' }, { by: { b: 2, a: 1 }, day: 'd', at: '2' }), true);
  assert.equal(same({ day: 'd', n: 1 }, { day: 'd', n: 2 }), false);
});

test('axis maximum rounds to a clean number', () => {
  assert.equal(niceMax(2671.9), 3000);
  assert.equal(niceMax(3), 3);
  assert.equal(niceMax(1), 1);
  assert.equal(niceMax(140), 150);
});

test('--help prints usage and never runs; an unknown flag is refused, not run', () => {
  assert.equal(parseArgs(['--help']).help, true);
  assert.equal(parseArgs(['--dry']).help, undefined);
  assert.match(USAGE, /--dry/);
  assert.throws(() => parseArgs(['--nope']), /unknown option --nope/);
});

test('engine models read the env when called, so <data>/.env overrides take effect', async () => {
  const { ENGINES, estimateCallUsd } = await import('./engines.mjs');
  const prev = process.env.VIS_GEMINI_MODEL;
  try {
    delete process.env.VIS_GEMINI_MODEL;
    assert.equal(ENGINES.gemini.model, 'gemini-3.6-flash');
    process.env.VIS_GEMINI_MODEL = 'gemini-3.5-flash-lite';
    assert.equal(ENGINES.gemini.model, 'gemini-3.5-flash-lite');
    assert.equal(ENGINES.gemini.price.in, 0.25);
    assert.ok(estimateCallUsd('gemini') > 0);
  } finally {
    if (prev === undefined) delete process.env.VIS_GEMINI_MODEL; else process.env.VIS_GEMINI_MODEL = prev;
  }
});
