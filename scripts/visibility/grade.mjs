// Strict, deterministic grader for one answer-engine reply.
// No model in the loop: the same text always gets the same grade, so a change
// in the time series is a change in the answers, not in the grader.
import fs from 'node:fs';

const here = new URL('.', import.meta.url);
// Bump when grading rules or lexicon change; `run.mjs --steps regrade` re-grades stored raw answers.
export const GRADER_VERSION = 2;
export const LEXICON = JSON.parse(fs.readFileSync(new URL('lexicon.json', here), 'utf8'));

const SLATEBOX_RE = /\bslate\s?box\b/i;
const SLATEBOX_HOST_RE = /(^|\.)slatebox\.(com|team)$/i;

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const productMatchers = LEXICON.products.map((p) => ({
  name: p.name,
  self: !!p.self,
  re: new RegExp(`(?<![\\w-])(?:${[p.name, ...(p.aliases || [])].map(escapeRe).join('|')})(?![\\w-])`, p.caseSensitive ? 'g' : 'gi'),
}));

// Markdown links and bare URLs must not count as a product being named in
// prose (a Miro comparison URL is not "Miro mentioned").
function proseOf(text) {
  return String(text || '')
    .replace(/\]\((https?:[^)\s]+)\)/g, ']')
    .replace(/https?:\/\/\S+/g, ' ');
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

// Products in order of first appearance in the answer.
export function namedProducts(text) {
  const prose = proseOf(text);
  const found = [];
  for (const m of productMatchers) {
    m.re.lastIndex = 0;
    const hit = m.re.exec(prose);
    if (hit) found.push({ name: m.name, self: m.self, at: hit.index });
  }
  return found.sort((a, b) => a.at - b.at);
}

// Sentences (and list lines) that talk about Slatebox: where correctness is judged.
export function slateboxPassages(text) {
  const out = [];
  const lines = String(text || '').split(/\n+/);
  for (const line of lines) {
    if (!SLATEBOX_RE.test(line)) continue;
    // Judge sentence by sentence, so "Miro is not open source" next to a
    // Slatebox sentence is not read as a claim about Slatebox.
    for (const s of line.split(/(?<=[.!?])\s+(?=[A-Z*\[(])/)) if (SLATEBOX_RE.test(s)) out.push(s);
  }
  return out;
}

const OPEN_RE = /\bopen[- ]source\b|\bMIT[- ]licen[cs]ed\b|\bAGPL\b|\bApache[- ]2/i;
const CLOSED_RE = /\b(?:not|isn't|is not|no longer)\s+open[- ]source\b|\bclosed[- ]source\b|\bproprietary\b/i;
const FREE_RE = /\bfree\b|\bno cost\b|\$0\b/i;
const PAID_ONLY_RE = /\b(?:no free (?:plan|tier|version)|paid[- ]only|requires a (?:paid )?subscription|not free)\b/i;
const REPORTED_RE = /\b(?:one|some|other|several|older|outdated|third[- ]party)\s+(?:\w+\s+){0,2}(?:says?|claims?|lists?|describes?|reports?)\b|\b(?:out of date|outdated|predate|no longer accurate)\b/i;
// Prices Slatebox used to charge; any of these in a Slatebox passage is stale.
const STALE_PRICE_RE = /\$\s?(?:6|8)(?:\.00)?(?:\s?(?:\/|per)\s?(?:user|seat|month|mo)\b|\b)/i;

export function grade(answer, query = {}) {
  const text = String(answer?.text || '');
  const products = namedProducts(text);
  const selfIdx = products.findIndex((p) => p.self);
  const mentioned = SLATEBOX_RE.test(proseOf(text)) || selfIdx >= 0;
  const rank = selfIdx >= 0 ? selfIdx + 1 : null;
  const cited = [...new Set((answer?.citations || []).map((c) => c.url).filter((u) => SLATEBOX_HOST_RE.test(hostOf(u)) || SLATEBOX_HOST_RE.test(hostOf(decodeRedirect(u)))))];
  const inlineSlatebox = [...new Set((text.match(/https?:\/\/[^\s)\]]+/g) || []).filter((u) => SLATEBOX_HOST_RE.test(hostOf(u))))];
  const slateboxUrls = [...new Set([...cited, ...inlineSlatebox])];
  // Sentences that report someone else's (often outdated) claim are not the
  // engine's own claim: "One directory says Slatebox has no free plan, but...".
  const passages = slateboxPassages(text).filter((p) => !REPORTED_RE.test(p));
  const blob = passages.join('\n');
  const flags = {
    saysOpenSource: mentioned && OPEN_RE.test(blob) && !CLOSED_RE.test(blob),
    saysClosed: mentioned && CLOSED_RE.test(blob),
    saysFree: mentioned && FREE_RE.test(blob) && !PAID_ONLY_RE.test(blob),
    saysPaidOnly: mentioned && PAID_ONLY_RE.test(blob),
    stalePricing: mentioned && STALE_PRICE_RE.test(blob),
  };
  // Correct = named, and nothing it says about Slatebox is known-wrong.
  const correct = mentioned ? !(flags.saysClosed || flags.saysPaidOnly || flags.stalePricing) : null;
  return {
    queryId: query.id,
    group: query.group,
    mentioned,
    rank,
    productsNamed: products.length,
    competitors: products.filter((p) => !p.self).map((p) => p.name),
    slateboxUrls,
    citedSlatebox: slateboxUrls.length > 0,
    flags,
    correct,
  };
}

// Gemini grounding returns vertexaisearch redirect URLs; the title carries the
// host. Undo what we can without a network call.
export function decodeRedirect(url) {
  try {
    const u = new URL(url);
    const inner = u.searchParams.get('url') || u.searchParams.get('u') || u.searchParams.get('q');
    return inner && /^https?:/.test(inner) ? inner : url;
  } catch {
    return url;
  }
}

// Citation hosts, with Gemini's title-as-host fallback.
export function citationHosts(citations = []) {
  return citations.map((c) => {
    const h = hostOf(decodeRedirect(c.url));
    if (h && !/vertexaisearch|googleusercontent/.test(h)) return h;
    const t = String(c.title || '').toLowerCase().trim();
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(t) ? t.replace(/^www\./, '') : h;
  });
}

export function gradeWithHosts(answer, query) {
  const g = grade(answer, query);
  const hosts = citationHosts(answer?.citations || []);
  if (!g.citedSlatebox && hosts.some((h) => SLATEBOX_HOST_RE.test(h))) {
    g.citedSlatebox = true;
    g.slateboxUrls = [...new Set([...g.slateboxUrls, ...hosts.filter((h) => SLATEBOX_HOST_RE.test(h)).map((h) => `https://${h}/`)])];
  }
  g.citationHosts = [...new Set(hosts.filter(Boolean))].slice(0, 30);
  return g;
}
