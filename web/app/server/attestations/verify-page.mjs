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
.bad { background: #fbe4e2; color: #b3261e; }
#drop { border: 2px dashed color-mix(in srgb, currentColor 30%, transparent); border-radius: 12px; padding: 1.5rem; text-align: center; }
#drop.over { border-color: #1f6feb; }
.result { margin-top: 1rem; font-weight: 600; }
.result.ok { color: #19692c; } .result.bad { color: #b3261e; }
button { font: inherit; padding: .2rem .6rem; border-radius: 6px; border: 1px solid color-mix(in srgb, currentColor 30%, transparent); background: transparent; color: inherit; cursor: pointer; }
a { color: #1f6feb; }
.small { font-size: .9rem; opacity: .8; }
`

/** The page for a record (core.mjs get), or for a course certificate (server/learn/certificates.mjs publicRecord). */
export function verifyPage(record, { nonce, appName = 'Slatebox', badge = '' } = {}) {
  if (record?.kind === 'certificate') return certificatePage(record, { nonce, appName, badge })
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
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Not found · ${esc(appName)}</title><style>${STYLE}</style></head><body><main><h1>No certificate or signed-off version here</h1><p class="lead">Check that the whole address was copied. Nothing at this address can be verified: no course certificate and no signed-off slate version has it. The record of a signed-off version is kept for at least 24 months after it was made.</p></main></body></html>`
}

// A course certificate (Slatebox Learn): the badge, who earned it, the course and the version they took, the score,
// when it was issued and when it lapses, whether the course's chain of certificates checks out, and what to do with it
// (download the badge, copy the address, add it to LinkedIn). The page's one script copies the address.
const CERT_SCRIPT = `
const copy = document.getElementById('share')
const said = document.getElementById('shared')
if (copy) copy.addEventListener('click', () => {
  const done = () => { said.textContent = 'Address copied.' }
  if (navigator.clipboard) navigator.clipboard.writeText(document.body.dataset.url).then(done, () => { said.textContent = document.body.dataset.url })
  else said.textContent = document.body.dataset.url
})
`
const dateOnly = (iso) => new Date(iso).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })

/**
 * What the page says of the certificate's signed credential (certificates.mjs credentialCheck): verified and by whom,
 * revoked, or why it failed. → { cls, text } or null (no signed credential).
 */
export function credentialStatus(record) {
  const check = record.credentialCheck
  if (record.revoked || check?.revoked) return { cls: 'bad', text: `Revoked${record.revokedAt ? ` on ${dateOnly(record.revokedAt)}` : ''} · the issuer withdrew this certificate` }
  if (!check) return null
  if (check.ok) return { cls: 'good', text: `Verified · signed by ${check.signedBy}` }
  const why = (check.problems || []).map((p) => p.message).filter(Boolean).join(' ')
  return { cls: 'bad', text: `Not verified · ${why || 'the signature does not check out'}` }
}

/**
 * Where a certificate is shared from: a LinkedIn post and an X post of its /verify address (plain links: nothing is sent
 * to either until the person posts it there). Never for a revoked one. → [{ id, label, href }]
 */
export function shareLinks(record) {
  if (record?.revoked || !record?.verifyUrl) return []
  const badge = record.badge?.name || record.course?.title || 'a course'
  const linkedIn = new URL('https://www.linkedin.com/sharing/share-offsite/')
  linkedIn.searchParams.set('url', record.verifyUrl)
  const x = new URL('https://x.com/intent/post')
  x.searchParams.set('text', `I earned ${badge}${record.issuedBy?.name ? `, issued by ${record.issuedBy.name}` : ''}.`)
  x.searchParams.set('url', record.verifyUrl)
  return [{ id: 'share-linkedin', label: 'Post on LinkedIn', href: linkedIn.href }, { id: 'share-x', label: 'Post on X', href: x.href }]
}

/** The line under a certificate's heading: the course, who issued it and who verified it ("verified by slatebox.com"). */
export function issuedByLine(record) {
  return `${record.course?.title} · issued by ${record.issuedBy?.name || record.issuer}${record.issuedBy?.verifiedBy ? ` · verified by ${record.issuedBy.verifiedBy}` : ''}`
}

/** A certificate's page. badge: the badge SVG markup (certificate-render.mjs badgeSvg), drawn inline. */
export function certificatePage(record, { nonce, appName = 'Slatebox', badge = '' } = {}) {
  const lapsed = record.expired === true
  const status = credentialStatus(record)
  const signed = record.credential && record.credentialCheck
  const chain = record.chainOk === false
    ? '<span class="badge warn">The chain of certificates for this course does not check out</span>'
    : '<span class="badge good">Unbroken</span>'
  const validity = !record.expiresAt
    ? 'Does not lapse'
    : lapsed
      ? `<span class="badge warn">Lapsed on ${esc(dateOnly(record.expiresAt))}</span>`
      : `Valid until ${esc(dateOnly(record.expiresAt))}`
  const score = record.score?.max ? `${esc(record.score.score)} of ${esc(record.score.max)} (${esc(record.score.percent)}%)` : 'No knowledge checks in this course'
  const rows = [
    status && ['Signature', `<span id="vc-status" class="badge ${status.cls}">${esc(status.text)}</span>`],
    signed && ['Credential', `Open Badges 3.0 (W3C Verifiable Credential), issuer <code>${esc(record.credentialCheck.issuer)}</code>${record.credentialCheck.key ? `, key <code>${esc(record.credentialCheck.key.split('#').pop())}</code>` : ''}`],
    ['Earned by', esc(record.learner?.name)],
    ['Course', `${esc(record.course?.title)}, version ${esc(record.course?.version)}`],
    ['Badge', esc(record.badge?.name)],
    record.badge?.criteria && ['What it takes', esc(record.badge.criteria)],
    ['Score', score],
    Array.isArray(record.checks) && record.checks.length > 1 && ['Checks', record.checks.map((c) => `${esc(c.title || 'Knowledge check')}: ${esc(c.percent)}%${Number.isFinite(c.passMark) ? ` (pass mark ${esc(c.passMark)}%)` : ''}`).join('<br>')],
    Array.isArray(record.badge?.alignment) && record.badge.alignment.length && ['Aligned to', record.badge.alignment.map((a) => `<a href="${esc(a.targetUrl)}" rel="noopener noreferrer">${esc([a.targetFramework, a.targetCode].filter(Boolean).join(' '))}${a.targetFramework || a.targetCode ? ': ' : ''}${esc(a.targetName)}</a>`).join('<br>')],
    Array.isArray(record.badge?.basedOn) && record.badge.basedOn.length && ['Based on', `${record.badge.basedOn.map((b) => `<a href="${esc(b.url)}" rel="noopener noreferrer">${esc(b.title)}</a>${b.author ? ` (${esc(b.author)})` : ''}, ${b.licenseUrl ? `<a href="${esc(b.licenseUrl)}" rel="noopener noreferrer">${esc(b.license)}</a>` : esc(b.license)}`).join('<br>')}<br><small>Adapted from these sources. Their authors do not issue or endorse this badge.</small>`],
    ['Issued', `${esc(dateOnly(record.issuedAt))} by ${esc(record.issuer)}`],
    ['Validity', validity],
    record.renews && ['Renews', `<a href="${esc(record.renews)}">The certificate before this one</a>`],
    ['Record SHA-256', `<code>${esc(record.entryHash)}</code>`],
    ['Chain', chain],
  ].filter(Boolean)
  const links = [
    signed && `<a href="${esc(record.credential.json)}" download>Download the credential (JSON)</a>`,
    signed && `<a href="${esc(record.credential.png)}" download>Badge with credential (PNG)</a>`,
    signed && `<a href="${esc(record.credential.svg)}" download>Badge with credential (SVG)</a>`,
    !signed && `<a href="${esc(record.badgeUrls?.svg)}" download>Download the badge (SVG)</a>`,
    !signed && `<a href="${esc(record.badgeUrls?.png)}" download>Download the badge (PNG)</a>`,
    !record.revoked && `<a id="linkedin" href="${esc(record.linkedInUrl)}" rel="noopener noreferrer">Add to LinkedIn</a>`,
    ...shareLinks(record).map((link) => `<a id="${link.id}" href="${esc(link.href)}" rel="noopener noreferrer">${esc(link.label)}</a>`),
    `<a href="${esc(record.verifyUrl)}.json">The record as JSON</a>`,
  ].filter(Boolean)
  // what a link preview shows (LinkedIn, X, a chat): the badge picture, who earned it, who issued and verified it
  const heading = `${record.learner?.name} earned ${record.badge?.name || record.course?.title}`
  const preview = record.revoked ? '' : [
    ['og:type', 'website'], ['og:title', heading], ['og:description', issuedByLine(record)], ['og:url', record.verifyUrl],
    record.badgeUrls?.png && ['og:image', record.badgeUrls.png], ['og:site_name', appName],
  ].filter(Boolean).map(([key, value]) => `<meta property="${key}" content="${esc(value)}">`).concat('<meta name="twitter:card" content="summary">').join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(record.badge?.name || record.course?.title)} · Certificate · ${esc(appName)}</title>
${preview}
<style>${STYLE}
.seal { width: 9rem; height: 9rem; float: right; margin: 0 0 1rem 1rem; }
.seal svg { width: 100%; height: 100%; }
.actions { display: flex; flex-wrap: wrap; gap: .5rem 1.25rem; align-items: center; margin: 0 0 1.5rem; }
</style>
</head>
<body data-url="${esc(record.verifyUrl)}">
<main>
<div class="seal">${badge}</div>
<h1>${esc(heading)}</h1>
<p id="issued-by" class="issued-by">${esc(issuedByLine(record))}</p>
<p class="lead">${record.revoked ? 'This certificate was revoked by its issuer.' : lapsed ? 'This certificate has lapsed: the course must be taken again to renew it.' : `A certificate for finishing a course in ${esc(appName)}.`} Anyone with this address can check it.</p>
<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
<div class="actions"><button id="share" type="button">Copy the address</button>${links.join('')}<span id="shared" class="small" role="status" aria-live="polite"></span></div>
<p class="small">The record's hash covers who earned it, the course version and its content, the score and the dates. Each certificate for this course is chained to the one before it, and the course team's activity log keeps an entry for each, so a changed or removed certificate shows here.</p>
${signed ? `<p class="small">The signed credential is checked on this server against the issuer's published key (<code>${esc(record.credentialCheck.issuer)}</code>, its DID document) and its revocation list. Any Open Badges 3.0 verifier can check the downloaded file, or the badge with the credential baked in, the same way.</p>` : ''}
</main>
<script nonce="${esc(nonce)}" data-cfasync="false">${CERT_SCRIPT}</script>
</body>
</html>`
}
