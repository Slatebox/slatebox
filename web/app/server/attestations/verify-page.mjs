// /verify/<id>: the public page of a signed-off version. It shows the hash, who signed it off and
// when, and whether the slate's chain of sign-offs is unbroken; and it checks a file in the
// browser: the file is hashed on the visitor's computer (never uploaded), as it is and as
// canonical JSON, and compared with the record. Pure HTML; the page's one script runs under a
// nonce and reaches no address. data-cfasync="false": Cloudflare's Rocket Loader would otherwise
// swap it for its own loader, which the page's policy refuses, and the check would never run.
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export function verifyHeaders(nonce) {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    // no-transform: a proxy in front (Cloudflare) must not rewrite the page's script.
    'Cache-Control': 'no-store, no-transform',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; script-src 'nonce-${nonce}'; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`,
  }
}

const day = (iso) => new Date(iso).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'

// The canonical JSON the server hashes (canonical.mjs canonicalJson), in the browser.
const SCRIPT = `
const expected = document.body.dataset.hash
const out = document.getElementById('result')
const canonical = (v) => {
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : canonical(x))).join(',') + ']'
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
  if (typeof v === 'number' && !Number.isFinite(v)) return 'null'
  return JSON.stringify(v)
}
const hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
async function check(file) {
  out.className = 'result'
  out.textContent = 'Checking ' + file.name + '…'
  const bytes = await file.arrayBuffer()
  let hash = await hex(bytes)
  let how = 'as it is'
  if (hash !== expected) {
    try {
      const again = await hex(new TextEncoder().encode(canonical(JSON.parse(new TextDecoder().decode(bytes)))))
      if (again === expected) { hash = again; how = 'as canonical JSON' }
    } catch (e) { /* not JSON: the bytes' hash stands */ }
  }
  const ok = hash === expected
  out.className = 'result ' + (ok ? 'ok' : 'bad')
  out.textContent = ok ? 'This file is the signed-off version (it matches ' + how + ').' : 'This file is not the signed-off version. Its SHA-256 is ' + hash + '.'
}
const input = document.getElementById('file')
input.addEventListener('change', () => input.files[0] && check(input.files[0]))
const drop = document.getElementById('drop')
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over') })
drop.addEventListener('dragleave', () => drop.classList.remove('over'))
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) check(e.dataTransfer.files[0]) })
document.getElementById('copy').addEventListener('click', () => navigator.clipboard && navigator.clipboard.writeText(expected))
`

const STYLE = `
html { color-scheme: light dark; }
body { margin: 0; font: 16px/1.55 system-ui, sans-serif; }
main { width: min(44rem, 100% - 2rem); margin: 0 auto; padding: 2.5rem 0 4rem; }
h1 { font-size: 1.6rem; margin: 0 0 .25rem; }
.lead { margin: 0 0 1.5rem; opacity: .8; }
dl { display: grid; grid-template-columns: 11rem 1fr; gap: .6rem 1rem; margin: 0 0 2rem; }
dt { font-weight: 600; opacity: .75; }
dd { margin: 0; overflow-wrap: anywhere; }
code { font: .9em ui-monospace, monospace; }
.badge { display: inline-block; padding: .1rem .55rem; border-radius: 999px; font-size: .85rem; font-weight: 600; }
.good { background: #e3f4e8; color: #19692c; }
.warn { background: #fdf0d5; color: #7a4b00; }
#drop { border: 2px dashed color-mix(in srgb, currentColor 30%, transparent); border-radius: 12px; padding: 1.5rem; text-align: center; }
#drop.over { border-color: #1f6feb; }
.result { margin-top: 1rem; font-weight: 600; }
.result.ok { color: #19692c; } .result.bad { color: #b3261e; }
button { font: inherit; padding: .2rem .6rem; border-radius: 6px; border: 1px solid color-mix(in srgb, currentColor 30%, transparent); background: transparent; color: inherit; cursor: pointer; }
a { color: #1f6feb; }
.small { font-size: .9rem; opacity: .8; }
`

/** The page for a record (core.mjs get). */
export function verifyPage(record, { nonce, appName = 'Slatebox' } = {}) {
  const chain = record.chainOk === false
    ? '<span class="badge warn">The chain of sign-offs on this slate does not check out</span>'
    : '<span class="badge good">Unbroken</span>'
  const full = record.access === 'full'
  const rows = [
    full && ['Slate', esc(record.name)],
    ['Signed off by', esc(record.reviewer.name)],
    ['Date', esc(day(record.reviewedAt))],
    full && ['Review note', esc(record.note).replace(/\n/g, '<br>')],
    record.selfReview && ['Own change', '<span class="badge warn">The person who signed off also made changes in this version</span>'],
    full && record.sources?.length && ['Sources', record.sources.map((s) => `<a href="${esc(s.url)}" rel="noopener noreferrer nofollow">${esc(s.label ? `${s.label}: ${s.url}` : s.url)}</a>`).join('<br>')],
    full && record.imported && ['Imported from', `${record.imported.sourceUrl ? `${esc(record.imported.format)} · <a href="${esc(record.imported.sourceUrl)}" rel="noopener noreferrer nofollow">Open original</a> (${esc(record.imported.fileName)})` : `${esc(record.imported.format)} file ${esc(record.imported.fileName)}`}<br><code>${esc(record.imported.fileSha256)}</code>`],
    ['SHA-256', `<code>${esc(record.contentHash)}</code> <button id="copy" type="button">Copy</button>`],
    ['Version', `Revision ${esc(record.revision)}, sign-off ${esc(record.seq)} on this slate`],
    ['Chain', chain],
    record.slateDeleted && ['Slate', 'Deleted. This record stays, so a copy of the file can still be checked.'],
  ].filter(Boolean)
  const files = full && record.downloads
    ? `<p class="small">Download: <a href="${esc(record.downloads['slate.json'])}">slate JSON</a> · <a href="${esc(record.downloads['report.pdf'])}">report (PDF)</a> · <a href="${esc(record.downloads['picture.png'])}">picture (PNG)</a> · <a href="${esc(record.downloads['evidence.zip'])}">evidence bundle (ZIP)</a></p>`
    : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Signed-off version · ${esc(appName)}</title>
<style>${STYLE}</style>
</head>
<body data-hash="${esc(record.contentHash)}">
<main>
<h1>Signed-off diagram version</h1>
<p class="lead">A person reviewed this diagram in ${esc(appName)} and signed off this exact version. Check a copy of the file below.</p>
<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
${files}
<h2>Check a file</h2>
<div id="drop">
<p>Drop the slate JSON file here, or <label><input id="file" type="file" accept=".json,application/json"></label></p>
<p class="small">The file is checked on your computer. It is not uploaded.</p>
</div>
<p id="result" class="result" role="status" aria-live="polite"></p>
<p class="small">On a computer you can also run <code>shasum -a 256 slate.json</code> (or <code>sha256sum slate.json</code>) and compare the result with the hash above.</p>
</main>
<script nonce="${esc(nonce)}" data-cfasync="false">${SCRIPT}</script>
</body>
</html>`
}

export function notFoundPage({ appName = 'Slatebox' } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Not found · ${esc(appName)}</title><style>${STYLE}</style></head><body><main><h1>No signed-off version here</h1><p class="lead">Check the address. A record is kept for at least 24 months after it was made.</p></main></body></html>`
}
