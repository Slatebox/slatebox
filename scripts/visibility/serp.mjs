// Search-result rank. Brave Search API when BRAVE_SEARCH_API_KEY exists
// (free plan, 2,000 queries a month); otherwise every row is "n/a".
import { hostOf } from './grade.mjs';

export const SERP_OWNER_STEP = 'https://api-dashboard.search.brave.com/register: Free plan, create a key, put it in .env as BRAVE_SEARCH_API_KEY';

export function bestPosition(results) {
  for (let i = 0; i < results.length; i += 1) {
    if (/(^|\.)slatebox\.(com|team)$/.test(hostOf(results[i].url))) return { position: i + 1, url: results[i].url };
  }
  return { position: null, url: null };
}

export async function serpRank(env, q) {
  const key = env.BRAVE_SEARCH_API_KEY;
  if (!key) return { engine: 'brave', status: 'n/a', reason: 'no BRAVE_SEARCH_API_KEY' };
  const results = [];
  for (let offset = 0; offset < 3 && results.length < 50; offset += 1) {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=20&offset=${offset}&country=us`;
    const res = await fetch(url, { headers: { 'x-subscription-token': key, accept: 'application/json' } });
    if (!res.ok) return { engine: 'brave', status: 'error', reason: `HTTP ${res.status}` };
    const json = await res.json();
    const page = json?.web?.results || [];
    results.push(...page.map((r) => ({ url: r.url })));
    if (page.length < 20) break;
    await new Promise((r) => setTimeout(r, 1100)); // free plan: 1 request / second
  }
  const top = results.slice(0, 50);
  return { engine: 'brave', status: 'ok', checked: top.length, ...bestPosition(top) };
}
