// Turns per-query rows into daily summary rows, and compares days.
// Each engine answers one third of the panel a day (cost cap), so a day's
// score uses each query's latest answer inside a WINDOW-day window: a full
// panel pass, refreshed daily.
import { addDays, latestBy } from './store.mjs';

export const WINDOW = 3;

const mean = (xs) => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(3) : null);
const rate = (num, den) => (den ? +(num / den).toFixed(3) : null);

// Latest row per (engine, query) with date in (day - WINDOW, day].
export function windowRows(queryRows, day, { panelVersion, window = WINDOW } = {}) {
  const from = addDays(day, -(window - 1));
  const inWin = queryRows.filter((r) => r.date >= from && r.date <= day && (!panelVersion || r.panelVersion === panelVersion) && !r.error);
  return latestBy(inWin, (r) => `${r.engine}|${r.queryId}`);
}

export function summarise(rows) {
  const mentioned = rows.filter((r) => r.mentioned);
  const ranked = mentioned.map((r) => r.rank).filter((x) => Number.isFinite(x));
  return {
    n: rows.length,
    mentionRate: rate(mentioned.length, rows.length),
    avgRank: mean(ranked),
    citationRate: rate(rows.filter((r) => r.citedSlatebox).length, rows.length),
    correctRate: rate(mentioned.filter((r) => r.correct).length, mentioned.length),
  };
}

// One row per engine x group ('all' + each group), plus engine 'all'.
export function dailyRows(queryRows, day, { panelVersion, panelSize, serp = [], owned = null, window = WINDOW } = {}) {
  const win = windowRows(queryRows, day, { panelVersion, window });
  const engines = [...new Set(win.map((r) => r.engine))].sort();
  const groups = [...new Set(win.map((r) => r.group))].sort();
  const serpDay = latestBy(serp.filter((s) => s.date === day && s.status === 'ok'), (s) => s.queryId);
  const serpTop10 = serpDay.length ? serpDay.filter((s) => s.position && s.position <= 10).length : null;
  const serpTop50 = serpDay.length ? serpDay.filter((s) => s.position && s.position <= 50).length : null;
  const out = [];
  for (const engine of [...engines, 'all']) {
    const eRows = engine === 'all' ? win : win.filter((r) => r.engine === engine);
    for (const group of ['all', ...groups]) {
      const rows = group === 'all' ? eRows : eRows.filter((r) => r.group === group);
      if (!rows.length) continue;
      out.push({
        date: day,
        panelVersion,
        engine,
        group,
        window,
        coverage: rate(new Set(rows.map((r) => r.queryId)).size, group === 'all' ? panelSize : null) ?? undefined,
        ...summarise(rows),
        serpTop10: group === 'all' ? serpTop10 : undefined,
        serpTop50: group === 'all' ? serpTop50 : undefined,
        aiReferrals: owned ? owned.aiVisits + (owned.rumAiVisits || 0) : null,
        signups: owned ? owned.signups : null,
        ownedDay: owned?.day ?? null,
        costUsd: +latestBy(queryRows.filter((r) => r.date === day && !r.error && (engine === 'all' || r.engine === engine)), (r) => `${r.engine}|${r.queryId}`).reduce((a, r) => a + (r.costUsd || 0), 0).toFixed(4),
      });
    }
  }
  return out;
}

// Per-query movement: engines naming Slatebox now vs `days` ago.
export function climbers(queryRows, day, { panelVersion, days = 7, window = WINDOW } = {}) {
  const dates = [...new Set(queryRows.map((r) => r.date))].sort();
  let base = addDays(day, -days);
  let note = `${days} days ago (${base})`;
  if (!dates.some((d) => d <= base)) {
    base = dates.find((d) => d < day) || null;
    note = base ? `earliest comparable day (${base}); 7-day history not there yet` : 'no earlier day yet';
  }
  const score = (d) => {
    const m = new Map();
    if (!d) return m;
    for (const r of windowRows(queryRows, d, { panelVersion, window })) {
      const e = m.get(r.queryId) || { q: r.q, group: r.group, engines: 0, mentions: 0, ranks: [] };
      e.engines += 1;
      if (r.mentioned) e.mentions += 1;
      if (r.rank) e.ranks.push(r.rank);
      m.set(r.queryId, e);
    }
    return m;
  };
  const now = score(day);
  const then = score(base);
  const rows = [];
  for (const [id, e] of now) {
    const p = then.get(id);
    const delta = p ? e.mentions - p.mentions : null;
    const rankNow = mean(e.ranks);
    const rankThen = p ? mean(p.ranks) : null;
    rows.push({ queryId: id, q: e.q, group: e.group, mentionsNow: e.mentions, mentionsThen: p ? p.mentions : null, engines: e.engines, delta, rankNow, rankThen });
  }
  rows.sort((a, b) => (b.delta ?? -99) - (a.delta ?? -99) || b.mentionsNow - a.mentionsNow);
  return { base, note, rows };
}
