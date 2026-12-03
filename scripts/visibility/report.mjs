// Static HTML report, regenerated from the JSONL store on every run.
// Self-contained: inline SVG charts, no scripts from the network.
import fs from 'node:fs';
import { readJsonl, latestBy, FILES, addDays } from './store.mjs';
import { climbers, WINDOW } from './score.mjs';
import { AI_BOTS } from './owned.mjs';
import { SERP_OWNER_STEP } from './serp.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pct = (x) => (x == null ? 'n/a' : `${Math.round(x * 100)}%`);
const num = (x, d = 1) => (x == null ? 'n/a' : (+x).toFixed(d));
const SERIES = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'];

// Round an axis maximum up to a short step x 10^n, so tick labels are clean.
export function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
const tickFmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

// Line chart. series: [{name, points:[{x:'YYYY-MM-DD', y:number|null}]}]
export function lineChart({ title, series, yMax = null, yFmt = tickFmt, height = 200 }) {
  const xs = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort();
  const W = 640;
  const H = height;
  const L = 44;
  const R = 110;
  const T = 12;
  const B = 26;
  if (!xs.length) return `<figure class="chart"><figcaption>${esc(title)}</figcaption><p class="muted">No data yet.</p></figure>`;
  const ys = series.flatMap((s) => s.points.map((p) => p.y)).filter((v) => v != null);
  const top = yMax ?? niceMax(Math.max(1, ...ys));
  const x = (d) => L + (xs.length === 1 ? (W - L - R) / 2 : (xs.indexOf(d) * (W - L - R)) / (xs.length - 1));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const ticks = [0, 0.5, 1].map((f) => f * top);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">`;
  for (const t of ticks) svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${esc(yFmt(t))}</text>`;
  const step = Math.max(1, Math.ceil(xs.length / 6));
  xs.forEach((d, i) => {
    if (i % step === 0 || i === xs.length - 1) svg += `<text class="axis" x="${x(d)}" y="${H - 8}" text-anchor="middle">${d.slice(5)}</text>`;
  });
  series.forEach((s, i) => {
    const color = `var(${SERIES[i % SERIES.length]})`;
    const pts = s.points.filter((p) => p.y != null).sort((a, b) => (a.x < b.x ? -1 : 1));
    if (pts.length > 1) svg += `<polyline fill="none" stroke="${color}" stroke-width="2" points="${pts.map((p) => `${x(p.x)},${y(p.y)}`).join(' ')}"/>`;
    for (const p of pts) svg += `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="4" fill="${color}" stroke="var(--surface)" stroke-width="2"><title>${esc(s.name)} ${p.x}: ${esc(yFmt(p.y))}</title></circle>`;
  });
  // Direct labels at line ends (<= 4 series), nudged apart so they never overlap.
  if (series.length <= 4) {
    const labels = series
      .map((s, i) => ({ s, last: s.points.filter((p) => p.y != null).sort((a, b) => (a.x < b.x ? -1 : 1)).pop() }))
      .filter((l) => l.last)
      .map((l) => ({ name: l.s.name, lx: x(l.last.x) + 8, ly: y(l.last.y) + 4 }))
      .sort((a, b) => a.ly - b.ly);
    for (let i = 1; i < labels.length; i += 1) if (labels[i].ly - labels[i - 1].ly < 13) labels[i].ly = labels[i - 1].ly + 13;
    for (const l of labels) svg += `<text class="label" x="${l.lx}" y="${l.ly}">${esc(l.name)}</text>`;
  }
  svg += '</svg>';
  const legend = series.length > 1 ? `<div class="legend">${series.map((s, i) => `<span><i style="background:var(${SERIES[i % SERIES.length]})"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `<figure class="chart"><figcaption>${esc(title)}</figcaption>${legend}${svg}</figure>`;
}

function table(headers, rows) {
  return `<table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

export function buildReport(dir, { panel, ownerSteps = [], generatedAt = new Date().toISOString() } = {}) {
  const F = FILES(dir);
  const daily = latestBy(readJsonl(F.daily), (r) => `${r.date}|${r.panelVersion}|${r.engine}|${r.group}`);
  const queries = readJsonl(F.queries);
  const crawlers = latestBy(readJsonl(F.crawlers), (r) => `${r.day}|${r.bot}`);
  const owned = latestBy(readJsonl(F.owned), (r) => r.day);
  const rum = latestBy(readJsonl(F.rum), (r) => r.day);
  const serpRows = readJsonl(F.serp);
  const pv = panel?.panelVersion ?? Math.max(0, ...daily.map((r) => r.panelVersion || 0));
  const dv = daily.filter((r) => r.panelVersion === pv);
  const dates = [...new Set(dv.map((r) => r.date))].sort();
  const day = dates[dates.length - 1];
  const engines = [...new Set(dv.map((r) => r.engine))].filter((e) => e !== 'all').sort();
  const groups = [...new Set(dv.map((r) => r.group))].filter((g) => g !== 'all').sort();
  const pick = (engine, group, field) => dates.map((d) => ({ x: d, y: dv.find((r) => r.date === d && r.engine === engine && r.group === group)?.[field] ?? null }));

  const charts = [];
  charts.push(lineChart({ title: `Mention rate by engine (share of panel answers naming Slatebox, ${WINDOW}-day window)`, series: engines.map((e) => ({ name: e, points: pick(e, 'all', 'mentionRate') })), yMax: 1, yFmt: pct }));
  charts.push(lineChart({ title: 'Citation rate by engine (answers citing a slatebox.com URL)', series: engines.map((e) => ({ name: e, points: pick(e, 'all', 'citationRate') })), yMax: 1, yFmt: pct }));
  charts.push(lineChart({ title: 'Mention rate by query group (all engines)', series: groups.map((g) => ({ name: g, points: pick('all', g, 'mentionRate') })), yMax: 1, yFmt: pct }));
  charts.push(lineChart({ title: 'Average rank when named (1 = named first; lower is better)', series: engines.map((e) => ({ name: e, points: pick(e, 'all', 'avgRank') })), yFmt: (v) => num(v) }));

  const cDays = [...new Set(crawlers.map((r) => r.day))].sort().slice(-60);
  const fam = { OpenAI: /^(GPTBot|OAI-SearchBot|ChatGPT-User)$/, Anthropic: /^Claude/, Perplexity: /^Perplexity/, 'Search (Google+Bing)': /^(Googlebot|bingbot)$/ };
  charts.push(lineChart({
    title: 'Crawler hits per day, all slatebox.com hosts (Cloudflare)',
    series: Object.entries(fam).map(([name, re]) => ({ name, points: cDays.map((d) => ({ x: d, y: crawlers.filter((r) => r.day === d && re.test(r.bot)).reduce((a, r) => a + r.total, 0) })) })),
  }));
  const oDays = [...new Set([...owned.map((r) => r.day), ...rum.map((r) => r.day)])].sort().slice(-60);
  charts.push(lineChart({
    title: 'Visits arriving from AI assistants per day',
    series: [
      { name: 'app (growthEvents)', points: oDays.map((d) => ({ x: d, y: owned.find((r) => r.day === d)?.aiVisits ?? null })) },
      { name: 'site (Web Analytics)', points: oDays.map((d) => ({ x: d, y: rum.find((r) => r.day === d)?.aiVisits ?? null })) },
    ],
  }));
  charts.push(lineChart({
    title: 'Sign-ups per day (prod, non-guest accounts)',
    series: [
      { name: 'all sign-ups', points: oDays.map((d) => ({ x: d, y: owned.find((r) => r.day === d)?.signups ?? null })) },
      { name: 'from AI assistants', points: oDays.map((d) => ({ x: d, y: owned.find((r) => r.day === d)?.aiSignups ?? null })) },
    ],
  }));

  const serpLatest = latestBy(serpRows.filter((s) => s.date === day), (s) => s.queryId);
  const serpOk = serpLatest.filter((s) => s.status === 'ok');
  const serpHtml = serpOk.length
    ? lineChart({ title: 'Search rank: panel queries with slatebox.com in Brave top 10 / top 50', series: [{ name: 'top 10', points: pick('all', 'all', 'serpTop10') }, { name: 'top 50', points: pick('all', 'all', 'serpTop50') }] })
    : `<p class="muted">Search rank: n/a. No search-results source yet. Owner step: ${esc(SERP_OWNER_STEP)}. Until then answer-engine citations stand in for search rank.</p>`;

  const latest = dv.filter((r) => r.date === day && r.group === 'all');
  const summaryTable = table(
    ['Engine', 'Coverage', 'Mention', 'Avg rank', 'Cited', 'Correct', 'SERP top 10', 'AI referrals', 'Sign-ups', 'Cost today'],
    [...latest.filter((r) => r.engine !== 'all'), ...latest.filter((r) => r.engine === 'all')].map((r) => [esc(r.engine), pct(r.coverage), pct(r.mentionRate), num(r.avgRank), pct(r.citationRate), pct(r.correctRate), r.serpTop10 ?? 'n/a', r.aiReferrals ?? 'n/a', r.signups ?? 'n/a', `$${num(r.costUsd, 2)}`]),
  );
  const groupTable = table(
    ['Group', ...engines, 'all'],
    groups.map((g) => [esc(g), ...[...engines, 'all'].map((e) => pct(dv.find((r) => r.date === day && r.engine === e && r.group === g)?.mentionRate))]),
  );

  const cl = day ? climbers(queries, day, { panelVersion: pv }) : { rows: [], note: 'no data' };
  const moved = cl.rows.filter((r) => r.delta);
  const clTable = moved.length
    ? table(['Query', 'Group', 'Engines naming Slatebox now', 'Then', 'Change', 'Avg rank now', 'Then'], moved.map((r) => [esc(r.q), esc(r.group), r.mentionsNow, r.mentionsThen ?? 'n/a', r.delta > 0 ? `+${r.delta}` : r.delta, num(r.rankNow), num(r.rankThen)]))
    : `<p class="muted">No query moved. Compared with ${esc(cl.note)}.</p>`;

  const win = latestBy(queries.filter((r) => r.panelVersion === pv && day && r.date > addDays(day, -WINDOW) && r.date <= day && !r.error), (r) => `${r.engine}|${r.queryId}`);
  const hits = win.filter((r) => r.mentioned).sort((a, b) => (a.rank || 99) - (b.rank || 99));
  const hitTable = hits.length
    ? table(['Engine', 'Query', 'Rank', 'Cited', 'Flags'], hits.map((r) => [esc(r.engine), esc(r.q), r.rank ?? '-', r.slateboxUrls?.length ? esc(r.slateboxUrls.join(' ')) : 'no', esc(Object.entries(r.flags || {}).filter(([, v]) => v).map(([k]) => k).join(', ') || '-')]))
    : '<p class="muted">No answer in the current window names Slatebox yet.</p>';
  const comp = {};
  for (const r of win) for (const c of r.competitors || []) comp[c] = (comp[c] || 0) + 1;
  const compTable = table(['Product', 'Answers naming it'], Object.entries(comp).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [esc(k), v]));
  const cite = {};
  for (const r of win) for (const h of r.citationHosts || []) cite[h] = (cite[h] || 0) + 1;
  const citeTable = table(['Cited site', 'Answers citing it'], Object.entries(cite).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [esc(k), v]));

  const lastCrawl = cDays[cDays.length - 1];
  const crawlTable = table(['Bot', 'AI', `Hits ${lastCrawl || ''}`, 'Top hosts'], crawlers.filter((r) => r.day === lastCrawl).sort((a, b) => b.total - a.total).map((r) => [esc(r.bot), AI_BOTS.has(r.bot) ? 'yes' : '', r.total, esc(Object.entries(r.byHost || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([h, n]) => `${h} ${n}`).join(', '))]));

  const spend = latestBy(readJsonl(F.runs), (r) => r.date).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-14);
  const steps = ownerSteps.length ? `<ul>${ownerSteps.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '<p class="muted">None.</p>';

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Slatebox visibility scoreboard</title>
<style>
.viz-root{color-scheme:light;--surface:#fcfcfb;--ink:#0b0b0b;--ink2:#52514e;--grid:#e4e3df;--s1:#2a78d6;--s2:#eb6834;--s3:#1baf7a;--s4:#eda100;--s5:#e87ba4;--s6:#008300;--s7:#6250d6;--s8:#e34948}
@media (prefers-color-scheme:dark){.viz-root{color-scheme:dark;--surface:#1a1a19;--ink:#f0efec;--ink2:#c3c2b7;--grid:#34332f;--s1:#3987e5;--s2:#d95926;--s3:#199e70;--s4:#c98500;--s5:#d55181;--s6:#0ca30c;--s7:#9085e9;--s8:#e66767}}
body{margin:0;background:var(--surface);color:var(--ink);font:14px/1.45 system-ui,-apple-system,sans-serif}
main{max-width:1080px;margin:0 auto;padding:24px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px}
.muted{color:var(--ink2)}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(460px,1fr));gap:16px}
.chart{margin:0}.chart figcaption{font-weight:600;margin-bottom:4px}
svg{width:100%;height:auto}.grid{stroke:var(--grid);stroke-width:1}.axis{fill:var(--ink2);font-size:11px}.label{fill:var(--ink);font-size:11px}
.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--ink2)}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:4px 8px;border-bottom:1px solid var(--grid);vertical-align:top}th{color:var(--ink2);font-weight:600}
</style></head>
<body class="viz-root"><main>
<h1>Slatebox visibility scoreboard</h1>
<p class="muted">Panel v${esc(pv)} (${esc(panel?.queries?.length ?? '?')} fixed queries). Latest day ${esc(day || 'none')}. Each engine answers a third of the panel a day; rates use each query's latest answer in a ${WINDOW}-day window. Generated ${esc(generatedAt)}.</p>
<h2>Today</h2>${summaryTable}
<h2>Mention rate by group, today</h2>${groupTable}
<h2>Over time</h2><div class="grid2">${charts.join('')}</div>
<h2>Search rank</h2>${serpHtml}
<h2>Climbers and fallers</h2><p class="muted">Engines naming Slatebox per query, today vs ${esc(cl.note)}.</p>${clTable}
<h2>Answers that name Slatebox (current window)</h2>${hitTable}
<div class="grid2"><div><h2>Who the engines name instead</h2>${compTable}</div><div><h2>Sites the engines cite</h2>${citeTable}</div></div>
<h2>Crawlers, latest day</h2>${crawlTable}
<h2>Spend</h2>${table(['Day', 'AEO calls', 'Cost'], spend.map((r) => [esc(r.date), r.calls ?? 0, `$${num(r.costUsd, 2)}`]))}
<h2>Owner steps that would add data</h2>${steps}
</main></body></html>`;
}

export function writeReport(dir, opts) {
  const html = buildReport(dir, opts);
  fs.writeFileSync(FILES(dir).report, html);
  return FILES(dir).report;
}
