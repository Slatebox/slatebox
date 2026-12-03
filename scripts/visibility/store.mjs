// Append-only JSONL store. Rows are never rewritten; a corrected row is a new
// row with a later `at`, and readers keep the latest row per key.
import fs from 'node:fs';
import path from 'node:path';

export function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // A torn last line (crash mid-write) is skipped, never fatal.
    }
  }
  return out;
}

export function appendJsonl(file, rows) {
  if (!rows.length) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}

export function latestBy(rows, keyFn) {
  const m = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    const prev = m.get(k);
    if (!prev || String(r.at || '') >= String(prev.at || '')) m.set(k, r);
  }
  return [...m.values()];
}

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function utcDay(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

export const FILES = (dir) => ({
  queries: path.join(dir, 'aeo-queries.jsonl'),
  daily: path.join(dir, 'daily.jsonl'),
  serp: path.join(dir, 'serp.jsonl'),
  crawlers: path.join(dir, 'crawlers.jsonl'),
  paths: path.join(dir, 'crawler-paths.jsonl'),
  owned: path.join(dir, 'owned.jsonl'),
  rum: path.join(dir, 'rum.jsonl'),
  runs: path.join(dir, 'runs.jsonl'),
  raw: (day, engine) => path.join(dir, 'raw', day, `${engine}.jsonl`),
  report: path.join(dir, 'report.html'),
});
