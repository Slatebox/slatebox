// /verify/<id>: the public page of a signed-off version. It shows the hash, who signed it off and
// when, and whether the slate's chain of sign-offs is unbroken; and it checks a file in the
// browser: the file is hashed on the visitor's computer (never uploaded), as it is and as
// canonical JSON, and compared with the record. Pure HTML; the page's one script runs under a
// nonce and reaches no address. data-cfasync="false": Cloudflare's Rocket Loader would otherwise
// swap it for its own loader, which the page's policy refuses, and the check would never run.
import { MOVED_WORDS } from '../learn/certificate-move.mjs'
import { hiddenFromSigner, ownChangeWords, STATEMENT_NOTE, questionsNotice } from '../../imports/api/common/sign-off-words.mjs'
import { certificateLabel, PAPERS, writtenDate } from '../learn/certificate-render.mjs'
import { MADE_WITH_REF, madeWithLinkHtml } from '../../imports/api/common/made-with.mjs'
import { SHARE_CARD_SIZE, linkedInFields, linkedInShareUrl, readmeMarkdown, shareCardUrl, suggestedPost } from '../../imports/api/common/learn/badge-share.mjs'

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
export function verifyPage(record, { nonce, appName = 'Slatebox', badge = '', shareCard = false, madeWith = false, cloud = true, paper = null, picture = false } = {}) {
  if (record?.kind === 'certificate' || record?.kind === 'completion-record') return certificatePage(record, { nonce, appName, badge, shareCard, madeWith, cloud, paper, picture })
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
    !record.selfReview && record.ownChange && ['Own change', esc(ownChangeWords(record))],
    record.statement && ['Statement', `“${esc(record.statement)}”<br><span class="small">${esc(STATEMENT_NOTE)}</span>`],
    hiddenFromSigner(record) && ['Hidden notes', esc(hiddenFromSigner(record))],
    questionsNotice(record) && ['Left out', esc(questionsNotice(record))],
    full && record.sources?.length && ['Sources', record.sources.map((s) => `<a href="${esc(s.url)}" rel="noopener noreferrer nofollow">${esc(s.label ? `${s.label}: ${s.url}` : s.url)}</a>`).join('<br>')],
    full && record.imported && ['Imported from', `${record.imported.sourceUrl ? `${esc(record.imported.format)} · <a href="${esc(record.imported.sourceUrl)}" rel="noopener noreferrer nofollow">Open original</a> (${esc(record.imported.fileName)})` : `${esc(record.imported.format)} file ${esc(record.imported.fileName)}`}<br><code>${esc(record.imported.fileSha256)}</code>`],
    ['SHA-256', `<code>${esc(record.contentHash)}</code> <button id="copy" type="button">Copy</button>`],
    ['Version', `Revision ${esc(record.revision)}, sign-off ${esc(record.seq)} on this slate`],
    ['Chain', chain],
    record.slateDeleted && ['Slate', 'Deleted. This record stays, so a copy of the file can still be checked.'],
  ].filter(Boolean)
  const files = full && record.downloads
    ? `<p class="small">Download: ${record.downloads['slate.json'] ? `<a href="${esc(record.downloads['slate.json'])}">slate JSON</a> · ` : ''}<a href="${esc(record.downloads['report.pdf'])}">report (PDF)</a> · <a href="${esc(record.downloads['picture.png'])}">picture (PNG)</a> · <a href="${esc(record.downloads['evidence.zip'])}">evidence bundle (ZIP)</a>${record.downloads['slate.json'] ? '' : '<br>The full file is available to people who can edit the slate.'}</p>`
    : full && record.filesNote ? `<p class="small">${esc(record.filesNote)}</p>` : ''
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

/** A certificate that was erased (its school account deleted): it says only that, never whose it was, for what, or what
 * kind of account held it. */
export const ERASED_WORDS = Object.freeze({
  title: 'This certificate no longer exists',
  lead: 'Nothing at this address can be verified any more.',
})
export function erasedPage({ appName = 'Slatebox' } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>No longer exists · ${esc(appName)}</title><style>${STYLE}</style></head><body><main><h1>${ERASED_WORDS.title}</h1><p class="lead">${ERASED_WORDS.lead}</p></main></body></html>`
}

/** A certificate moved to its holder's own account (learn/certificate-move.mjs): that it moved, never where or whose. */
export function movedPage({ appName = 'Slatebox' } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Moved · ${esc(appName)}</title><style>${STYLE}</style></head><body><main><h1>${MOVED_WORDS.title}</h1><p class="lead">${MOVED_WORDS.lead}</p></main></body></html>`
}

/** Too many ask at once, or for the same certificate: the page that asks again by itself (its Refresh header, routes.mjs). */
export function comingPage({ appName = 'Slatebox' } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Your certificate is coming · ${esc(appName)}</title><style>${STYLE}</style></head><body><main><h1>Your certificate is coming</h1><p class="lead">Many requests came at the same time. It comes by itself in a few seconds: leave this page open.</p></main></body></html>`
}

/** A download address past its hour, opened in a browser: the way back to the version. It names nothing about the slate. */
export function expiredDownloadPage(id, { appName = 'Slatebox' } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Download expired · ${esc(appName)}</title><style>${STYLE}</style></head><body><main><h1>This download address has expired</h1><p class="lead">A download address works for an hour. Open the version again to get a new one.</p><p><a href="/verify/${esc(encodeURIComponent(id))}">Open the version</a></p></main></body></html>`
}

// A course certificate (Slatebox Learn): the badge, who earned it, the course and the version they took, the score,
// when it was issued and when it lapses, whether the course's chain of certificates checks out, and what to do with it
// (save it as a PDF or a picture, print it, download the badge, copy the address, add it to LinkedIn, share it). The
// certificate itself is a picture on the page (/verify/<id>/certificate.svg) and is all that is printed; every fact on it
// is in the page's own words below. The page's one script prints, and copies: the address, each LinkedIn field, the
// suggested post and the README Markdown (a button's data-copy, and data-said for what it says).
const CERT_SCRIPT = `
const said = document.getElementById('shared')
const put = (text, done) => {
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => { said.textContent = done }, () => { said.textContent = text })
  else said.textContent = text
}
const copy = document.getElementById('share')
if (copy) copy.addEventListener('click', () => put(document.body.dataset.url, 'Address copied.'))
for (const button of document.querySelectorAll('button[data-copy]')) {
  button.addEventListener('click', () => put(button.dataset.copy, button.dataset.said || 'Copied.'))
}
const print = document.getElementById('print')
if (print) print.addEventListener('click', () => window.print())
`

/**
 * What the page says of the certificate's signed credential (certificates.mjs credentialCheck): verified and by whom,
 * revoked, or why it failed. → { cls, text } or null (no signed credential).
 */
export function credentialStatus(record) {
  const check = record.credentialCheck
  if (record.revoked || check?.revoked) return { cls: 'bad', text: `Revoked${record.revokedAt ? ` on ${writtenDate(record.revokedAt)}` : ''} · the issuer withdrew this certificate` }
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
  const linkedIn = new URL(linkedInShareUrl(record.verifyUrl))
  const x = new URL('https://x.com/intent/post')
  x.searchParams.set('text', `I earned ${badge}${record.issuedBy?.name ? `, issued by ${record.issuedBy.name}` : ''}.`)
  x.searchParams.set('url', record.verifyUrl)
  return [{ id: 'share-linkedin', label: 'Share on LinkedIn', href: linkedIn.href }, { id: 'share-x', label: 'Post on X', href: x.href }]
}

/**
 * A library course's own page for whoever checks its certificate ("Take this course"), tagged like the mark
 * (ref=made-with, from=certificate) so the funnel counts it; null for a course that is not a library item (a project's).
 */
export function takeCoursePath(record) {
  const itemId = (/^lib:(.+)$/.exec(String(record?.course?.projectId || '')) || [])[1]
  if (!itemId) return null
  return `/library/${encodeURIComponent(itemId)}?${new URLSearchParams({ ref: MADE_WITH_REF, from: 'certificate' })}`
}

/**
 * The certificate's foot for whoever checks it: Take this course (a library course) and "Made with Slatebox · Make your
 * own" when this server shows the mark (made-with.mjs). '' for a revoked certificate, or with neither.
 */
export function certificateFoot(record, { madeWith = false, cloud = true } = {}) {
  if (record?.revoked) return ''
  const take = takeCoursePath(record)
  const parts = [
    take && `<a id="take-course" href="${esc(take)}" rel="noopener">Take this course</a>`,
    madeWith && madeWithLinkHtml('certificate', { cloud }),
  ].filter(Boolean)
  return parts.length ? `<p id="made-with" class="made-with">${parts.join('')}</p>` : ''
}

/** The line under a certificate's heading: the course, who issued it and who verified it ("verified by slatebox.com"). */
export function issuedByLine(record) {
  return `${record.course?.title} · issued by ${record.issuedBy?.name || record.issuer}${record.issuedBy?.verifiedBy ? ` · verified by ${record.issuedBy.verifiedBy}` : ''}`
}

/**
 * "If LinkedIn didn't fill these in": LinkedIn's form may open empty (LinkedIn help a528030), so each field of the Add to
 * LinkedIn address is here to copy. '' for a revoked certificate or one with no LinkedIn address.
 */
export function linkedInFieldsPanel(record) {
  if (record?.revoked || !record?.linkedInUrl) return ''
  const fields = linkedInFields(record.linkedInUrl, { issuer: record.issuedBy?.name || record.issuer })
  if (!fields.length) return ''
  const rows = fields.map((field) => `<dt>${esc(field.label)}</dt><dd><code>${esc(field.value)}</code> <button type="button" data-copy="${esc(field.value)}" data-said="${esc(`${field.label} copied.`)}" aria-label="${esc(`Copy ${field.label}`)}">Copy</button>${field.hint ? `<br><span class="small">${esc(field.hint)}</span>` : ''}</dd>`).join('')
  return `<details id="linkedin-fields" class="fields"><summary>If LinkedIn didn't fill these in</summary><p class="small">Paste each one into LinkedIn's Add license or certification form.</p><dl>${rows}</dl></details>`
}

const CERT_STYLE = `
:root { --page: #f3f2ee; --card: #ffffff; --ink: #1c2230; --quiet: #565d6d; --line: rgba(28,34,48,.14); --act: #1f5fd0; --act-ink: #ffffff; }
@media (prefers-color-scheme: dark) { :root { --page: #14161b; --card: #1d2027; --ink: #f1f2f5; --quiet: #b0b6c3; --line: rgba(241,242,245,.18); --act: #8ab4ff; --act-ink: #10131a; } }
body { background: var(--page); color: var(--ink); }
main { width: min(62rem, 100% - 2rem); padding: 2rem 0 4rem; }
h1 { font-size: clamp(1.5rem, 1.1rem + 1.6vw, 2.2rem); line-height: 1.2; letter-spacing: -.01em; text-wrap: balance; overflow-wrap: anywhere; }
h2 { font-size: 1.15rem; margin: 0 0 .75rem; }
.lead, .small { opacity: 1; color: var(--quiet); }
.issued-by { margin: 0 0 .25rem; font-weight: 600; }
.lead { margin: 0 0 1.25rem; }
dt { opacity: 1; color: var(--quiet); }
a { color: var(--act); }
.certificate { margin: 0 0 1.25rem; }
.certificate img { display: block; width: 100%; height: auto; border-radius: 3px; background: #fffefa; box-shadow: 0 1px 2px rgba(20,24,35,.18), 0 18px 44px -18px rgba(20,24,35,.42); }
.actions { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; margin: 0 0 1rem; }
.actions a, .actions button, .markdown button { display: inline-flex; align-items: center; min-height: 2.75rem; box-sizing: border-box; padding: .4rem 1rem; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: inherit; font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
.actions a.main { background: var(--act); border-color: var(--act); color: var(--act-ink); }
.markdown button { display: flex; margin-top: .6rem; }
.actions a:hover, .actions button:hover, .markdown button:hover { border-color: currentColor; }
:focus-visible { outline: 3px solid var(--act); outline-offset: 2px; }
#shared { min-height: 1.5em; margin: 0 0 1rem; overflow-wrap: anywhere; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 1.5rem; margin: 0 0 1.25rem; }
.card dl { margin: 0; }
.card p:last-child { margin-bottom: 0; }
.show { display: grid; grid-template-columns: 10rem 1fr; gap: 1.5rem; align-items: center; }
.seal svg { display: block; width: 100%; height: auto; }
.files { margin: 0 0 .75rem; padding: 0; list-style: none; display: grid; gap: .5rem; }
.fields { margin: 0 0 1.25rem; }
.fields summary { cursor: pointer; font-weight: 600; padding: .5rem 0; }
.fields dl { margin: .75rem 0 0; }
.made-with { display: flex; flex-wrap: wrap; gap: .5rem 1.25rem; align-items: center; margin: 2rem 0 0; padding-top: 1rem; border-top: 1px solid var(--line); }
.made-with a { display: inline-block; padding: .5rem 0; }
@media (max-width: 40rem) {
  main { padding-top: 1.25rem; }
  dl { grid-template-columns: 1fr; gap: .1rem; }
  dd { margin: 0 0 .75rem; }
  .card { padding: 1.1rem; }
  .show { grid-template-columns: 1fr; }
  .seal { width: 9rem; margin: 0 auto; }
}
@media print {
  html { color-scheme: light; }
  body { background: none; }
  main { width: auto; padding: 0; }
  .framed > :not(.certificate) { display: none; }
  .certificate, .certificate img { margin: 0; width: 100vw; height: 100vh; }
  .certificate img { object-fit: contain; border-radius: 0; box-shadow: none; }
}
`

/**
 * A certificate's page, or a completion record's (a server with no signing key: it says so, and offers nothing that would
 * pass it for a badge that can be verified). badge: the badge SVG markup (certificate-render.mjs badgeSvg), drawn inline.
 * shareCard: its share card (/verify/<id>/share.png) is served. paper: 'letter' or 'a4', the paper this reader most
 * likely has; with none, no certificate picture or PDF is served. picture: /verify/<id>/certificate.png is served.
 */
export function certificatePage(record, { nonce, appName = 'Slatebox', badge = '', shareCard = false, madeWith = false, cloud = true, paper = null, picture = false } = {}) {
  const lapsed = record.expired === true
  const status = credentialStatus(record)
  const signed = record.credential && record.credentialCheck
  // a server with no signing key: a record, never something that reads as a verifiable badge
  const plain = record.kind === 'completion-record'
  const word = plain ? 'record' : 'certificate'
  const chain = record.chainOk === false
    ? `<span class="badge warn">The chain of ${word}s for this course does not check out</span>`
    : '<span class="badge good">Unbroken</span>'
  const validity = !record.expiresAt
    ? 'Does not lapse'
    : lapsed
      ? `<span class="badge warn">Lapsed on ${esc(writtenDate(record.expiresAt))}</span>`
      : `Valid until ${esc(writtenDate(record.expiresAt))}`
  const score = record.score?.max ? `${esc(record.score.score)} of ${esc(record.score.max)} (${esc(record.score.percent)}%)` : 'No knowledge checks in this course'
  const rows = [
    status && ['Signature', `<span id="vc-status" class="badge ${status.cls}">${esc(status.text)}</span>`],
    signed && ['Credential', `Open Badges 3.0 (W3C Verifiable Credential), issuer <code>${esc(record.credentialCheck.issuer)}</code>${record.credentialCheck.key ? `, key <code>${esc(record.credentialCheck.key.split('#').pop())}</code>` : ''}`],
    ['Earned by', esc(record.learner?.name)],
    // moved here from a school account (learn/certificate-move.mjs): when, never from which account
    record.moved?.note && ['Moved', esc(record.moved.note)],
    ['Course', `${esc(record.course?.title)}, version ${esc(record.course?.version)}`],
    ['Badge', esc(record.badge?.name)],
    record.badge?.criteria && ['What it takes', esc(record.badge.criteria)],
    ['Score', score],
    Array.isArray(record.checks) && record.checks.length > 1 && ['Checks', record.checks.map((c) => `${esc(c.title || 'Knowledge check')}: ${esc(c.percent)}%${Number.isFinite(c.passMark) ? ` (pass mark ${esc(c.passMark)}%)` : ''}`).join('<br>')],
    Array.isArray(record.badge?.alignment) && record.badge.alignment.length && ['Aligned to', record.badge.alignment.map((a) => `<a href="${esc(a.targetUrl)}" rel="noopener noreferrer">${esc([a.targetFramework, a.targetCode].filter(Boolean).join(' '))}${a.targetFramework || a.targetCode ? ': ' : ''}${esc(a.targetName)}</a>`).join('<br>')],
    Array.isArray(record.badge?.basedOn) && record.badge.basedOn.length && ['Based on', `${record.badge.basedOn.map((b) => `<a href="${esc(b.url)}" rel="noopener noreferrer">${esc(b.title)}</a>${b.author ? ` (${esc(b.author)})` : ''}, ${b.licenseUrl ? `<a href="${esc(b.licenseUrl)}" rel="noopener noreferrer">${esc(b.license)}</a>` : esc(b.license)}`).join('<br>')}<br><small>Adapted from these sources. Their authors do not issue or endorse this badge.</small>`],
    ['Issued', `${esc(writtenDate(record.issuedAt))} by ${esc(record.issuer)}`],
    ['Validity', validity],
    record.renews && ['Renews', `<a href="${esc(record.renews)}">The certificate before this one</a>`],
    ['Record SHA-256', `<code>${esc(record.entryHash)}</code>`],
    ['Chain', chain],
  ].filter(Boolean)
  const at = esc(`${new URL(record.verifyUrl, 'http://x').pathname}/certificate`)
  const framed = paper && !record.revoked ? PAPERS[paper] : null
  const other = paper === 'a4' ? 'letter' : 'a4'
  const PAPER_WORDS = { letter: 'US Letter', a4: 'A4' }
  const actions = [
    framed && `<a class="main" id="certificate-pdf" href="${at}.pdf?paper=${paper}" download>Download PDF</a>`,
    !record.revoked && !plain && `<a id="linkedin" href="${esc(record.linkedInUrl)}" rel="noopener noreferrer">Add to LinkedIn</a>`,
    framed && '<button id="print" type="button">Print</button>',
    framed && picture && `<a id="certificate-png" href="${at}.png?paper=${paper}" download>Save as picture</a>`,
    ...(plain ? [] : shareLinks(record).map((link) => `<a id="${link.id}" href="${esc(link.href)}" rel="noopener noreferrer">${esc(link.label)}</a>`)),
    !record.revoked && !plain && `<button id="suggested-post" type="button" data-copy="${esc(suggestedPost(record))}" data-said="Suggested post copied. Paste it into your LinkedIn post.">Copy a suggested post</button>`,
    '<button id="share" type="button">Copy the address</button>',
  ].filter(Boolean)
  const files = [
    signed && `<a href="${esc(record.credential.json)}" download>Download the credential (JSON)</a>`,
    signed && `<a href="${esc(record.credential.png)}" download>Badge with credential (PNG)</a>`,
    signed && `<a href="${esc(record.credential.svg)}" download>Badge with credential (SVG)</a>`,
    !signed && `<a href="${esc(record.badgeUrls?.svg)}" download>Download the badge (SVG)</a>`,
    !signed && `<a href="${esc(record.badgeUrls?.png)}" download>Download the badge (PNG)</a>`,
    framed && `<a href="${at}.pdf?paper=${other}" download>The certificate as a PDF for ${PAPER_WORDS[other]} paper</a>`,
    `<a href="${esc(record.verifyUrl)}.json">The record as JSON</a>`,
  ].filter(Boolean)
  // the holder's live README badge (GitHub, Hugging Face): its Markdown, linking back here
  const readme = record.revoked || plain ? '' : `<p class="small markdown" id="readme-badge">Your badge? Show it on a GitHub or Hugging Face profile: it stays current (verified, expired or revoked). <button id="copy-markdown" type="button" data-copy="${esc(readmeMarkdown(record))}" data-said="Markdown copied. Paste it into your README.">Copy Markdown</button></p>`
  // what a link preview shows (LinkedIn, X, a chat): the badge picture, who earned it, who issued and verified it
  const heading = plain ? `${record.learner?.name} finished ${record.course?.title}` : `${record.learner?.name} earned ${record.badge?.name || record.course?.title}`
  const preview = record.revoked || plain ? '' : [
    ['og:type', 'website'], ['og:title', heading], ['og:description', issuedByLine(record)], ['og:url', record.verifyUrl],
    ...(shareCard
      ? [['og:image', shareCardUrl(record.verifyUrl)], ['og:image:type', 'image/png'], ['og:image:width', String(SHARE_CARD_SIZE.width)], ['og:image:height', String(SHARE_CARD_SIZE.height)], ['og:image:alt', `${record.badge?.name || record.course?.title} badge, ${issuedByLine(record)}`]]
      : [record.badgeUrls?.png && ['og:image', record.badgeUrls.png]]),
    ['og:site_name', appName],
  ].filter(Boolean).map(([key, value]) => `<meta property="${key}" content="${esc(value)}">`)
    .concat(shareCard ? [`<meta name="twitter:card" content="summary_large_image">`, `<meta name="twitter:image" content="${esc(shareCardUrl(record.verifyUrl))}">`] : ['<meta name="twitter:card" content="summary">']).join('\n')
  const lead = record.revoked
    ? `This ${word} was revoked by its issuer.`
    : lapsed ? `This ${word} has lapsed: the course must be taken again to renew it.` : `A ${word} for finishing a course in ${esc(appName)}.`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(record.badge?.name || record.course?.title)} · ${plain ? 'Completion record' : 'Certificate'} · ${esc(appName)}</title>
${preview}
<style>${STYLE}${CERT_STYLE}${framed ? '@page { size: landscape; margin: 0; }' : ''}</style>
</head>
<body data-url="${esc(record.verifyUrl)}">
<main${framed ? ' class="framed"' : ''}>
<h1>${esc(heading)}</h1>
<p id="issued-by" class="issued-by">${esc(issuedByLine(record))}</p>
<p class="lead">${lead} Anyone with this address can check it.${record.note ? ` ${esc(record.note)}` : ''}</p>
${framed ? `<figure class="certificate"><img id="certificate" src="${at}.svg?paper=${paper}" width="${Math.round(framed.width)}" height="${Math.round(framed.height)}" alt="${esc(certificateLabel(record))}"></figure>` : ''}
<div class="actions">${actions.join('')}</div>
<p id="shared" class="small" role="status" aria-live="polite"></p>
${plain ? '' : linkedInFieldsPanel(record)}
<section class="card" aria-labelledby="facts"><h2 id="facts">What this ${word} says</h2>
<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section>
<section class="card show" aria-labelledby="badge-files"><div class="seal">${badge}</div><div><h2 id="badge-files">The badge and the files</h2>
<ul class="files">${files.map((link) => `<li>${link}</li>`).join('')}</ul>
${readme}</div></section>
<p class="small">The record's hash covers who earned it, the course version and its content, the score and the dates. Each certificate for this course is chained to the one before it, and the course team's activity log keeps an entry for each, so a changed or removed certificate shows here.</p>
${signed ? `<p class="small">The signed credential is checked on this server against the issuer's published key (<code>${esc(record.credentialCheck.issuer)}</code>, its DID document) and its revocation list. Any Open Badges 3.0 verifier can check the downloaded file, or the badge with the credential baked in, the same way.</p>` : ''}
${certificateFoot(record, { madeWith, cloud })}
</main>
<script nonce="${esc(nonce)}" data-cfasync="false">${CERT_SCRIPT}</script>
</body>
</html>`
}
