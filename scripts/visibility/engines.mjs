// Answer-engine probes for the visibility scoreboard.
// Each engine answers one panel query with its web search tool on and returns
// { text, citations: [{url,title}], model, usage, costUsd, searches }.
// Raw HTTP on purpose: this runs from a bare checkout (no npm install) on the
// build box, and talks to three providers the same way.
// Prices are estimates for the daily cost cap only; keep them conservative.

export const ENGINES = {
  // Models are read when called, not at import, so VIS_*_MODEL set in <data>/.env
  // (loaded by run.mjs after this module is imported) takes effect.
  gemini: {
    // A non-lite Flash with Google Search grounding. 2026-12-04 trial on one
    // daily slice: 3.6-flash grounded 10 of 13 answers, 3.8-flash 5 of 13,
    // 3.5-flash-lite 13 of 13 (gemini-2.5-flash is closed to new keys).
    get model() { return process.env.VIS_GEMINI_MODEL || 'gemini-3.6-flash'; },
    // $/1M tokens; Gemini 3.x grounding bills per search query ($14 / 1k past the free tier).
    get price() { return /lite/.test(this.model) ? { in: 0.25, out: 1.5, perSearch: 0.014 } : { in: 0.5, out: 3, perSearch: 0.014 }; },
    keyEnv: 'GEMINI_API_KEY',
  },
  openai: {
    get model() { return process.env.VIS_OPENAI_MODEL || 'gpt-5.4-mini'; },
    // web_search tool call: $10 / 1k calls.
    price: { in: 0.75, out: 4.5, perSearch: 0.01 },
    keyEnv: 'OPENAI_API_KEY',
  },
  anthropic: {
    get model() { return process.env.VIS_ANTHROPIC_MODEL || 'claude-haiku-5-5'; },
    // Haiku takes the basic search tool; the dynamic-filtering 20260209 variant
    // returned invalid_tool_input on it (2026-12-03 trial).
    get toolType() { return process.env.VIS_ANTHROPIC_SEARCH_TOOL || 'web_search_20250305'; },
    // web search: $10 / 1k searches.
    price: { in: 0.1, out: 0.5, perSearch: 0.01 },
    keyEnv: 'ANTHROPIC_API_KEY',
  },
};

// Upper-bound estimate of one call, used before a call to respect the cap.
export function estimateCallUsd(engine) {
  const p = ENGINES[engine].price;
  return (20000 * p.in + 2000 * p.out) / 1e6 + p.perSearch * 2;
}

export function costUsd(engine, usage) {
  const p = ENGINES[engine].price;
  const u = usage || {};
  return +(((u.inputTokens || 0) * p.in + (u.outputTokens || 0) * p.out) / 1e6 + (u.searches || 0) * p.perSearch).toFixed(5);
}

async function postJson(url, headers, body, timeoutMs = 120000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json?.error?.message || json?.error?.type || `HTTP ${res.status}`;
      const err = new Error(`${res.status} ${String(msg).slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(t);
  }
}

// ---- response parsers (pure, fixture-tested) ----

export function parseGemini(json) {
  const cand = json?.candidates?.[0] || {};
  const text = (cand.content?.parts || []).map((p) => p.text || '').join('');
  const gm = cand.groundingMetadata || {};
  const citations = (gm.groundingChunks || []).map((c) => ({ url: c.web?.uri || '', title: c.web?.title || '' })).filter((c) => c.url || c.title);
  const searches = (gm.webSearchQueries || []).length;
  const um = json?.usageMetadata || {};
  return {
    text,
    citations,
    usage: { inputTokens: (um.promptTokenCount || 0) + (um.toolUsePromptTokenCount || 0), outputTokens: (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0), searches },
    model: json?.modelVersion || '',
  };
}

export function parseOpenAI(json) {
  let text = '';
  const citations = [];
  let searches = 0;
  for (const item of json?.output || []) {
    if (item.type === 'web_search_call') searches += 1;
    if (item.type === 'message') {
      for (const c of item.content || []) {
        if (c.type === 'output_text') {
          text += c.text || '';
          for (const a of c.annotations || []) if (a.type === 'url_citation') citations.push({ url: a.url || '', title: a.title || '' });
        }
      }
    }
  }
  const u = json?.usage || {};
  return { text, citations, usage: { inputTokens: u.input_tokens || 0, outputTokens: u.output_tokens || 0, searches }, model: json?.model || '' };
}

export function parseAnthropic(json) {
  let text = '';
  const citations = [];
  for (const b of json?.content || []) {
    if (b.type === 'text') {
      text += b.text || '';
      for (const c of b.citations || []) if (c.url) citations.push({ url: c.url, title: c.title || '' });
    }
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const r of b.content) if (r.type === 'web_search_result' && r.url) citations.push({ url: r.url, title: r.title || '', source: 'result' });
    }
  }
  const u = json?.usage || {};
  const searches = u.server_tool_use?.web_search_requests || 0;
  return { text, citations, usage: { inputTokens: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), outputTokens: u.output_tokens || 0, searches }, model: json?.model || '' };
}

// ---- live calls ----

export async function ask(engine, question, env = process.env) {
  const cfg = ENGINES[engine];
  const key = env[cfg.keyEnv];
  if (!key) throw new Error(`missing ${cfg.keyEnv}`);
  let raw;
  let parsed;
  if (engine === 'gemini') {
    raw = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent`,
      { 'x-goog-api-key': key },
      { contents: [{ role: 'user', parts: [{ text: question }] }], tools: [{ google_search: {} }] },
    );
    parsed = parseGemini(raw);
  } else if (engine === 'openai') {
    raw = await postJson(
      'https://api.openai.com/v1/responses',
      { authorization: `Bearer ${key}` },
      { model: cfg.model, input: question, tools: [{ type: 'web_search' }], max_output_tokens: 4000 },
    );
    parsed = parseOpenAI(raw);
  } else if (engine === 'anthropic') {
    const body = (toolType) => ({
      model: cfg.model,
      max_tokens: 4000,
      messages: [{ role: 'user', content: question }],
      tools: [{ type: toolType, name: 'web_search', max_uses: 2 }],
    });
    const headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
    raw = await postJson('https://api.anthropic.com/v1/messages', headers, body(cfg.toolType));
    parsed = parseAnthropic(raw);
  } else {
    throw new Error(`unknown engine ${engine}`);
  }
  return { ...parsed, model: parsed.model || cfg.model, costUsd: costUsd(engine, parsed.usage), raw };
}
