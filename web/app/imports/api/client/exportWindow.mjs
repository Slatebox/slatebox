// The tab an export opens for its result (Save to Google Drive, Export to Google Docs, and any export
// that sends the slate somewhere and then shows it there).
//
// A browser lets a page open a tab only inside the click, so the tab is opened at once and pointed at
// the result when it is ready. Owner report 2026-12-02: that tab sat on a blank about: page while the
// picture was drawn and uploaded. Now it shows a Slatebox page at once, with the steps as they happen
// ("Drawing the picture", "Uploading", "Opening in Drive"), then goes to the result; if the export
// fails it says so, with a hint and a Close button. It is never left blank.

const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** The page written into the tab: the logo, the title, the steps (the first one under way). */
export function pendingPage({ title, steps = [], origin = '' }) {
  // The app's own logo and lettering (/fonts/fonts.css, served by the app): nothing from another host.
  const logo = `${origin}/brand/slatebox.svg`
  const fonts = `${origin}/fonts/fonts.css`
  const items = steps.map((step, i) => `<li data-step="${i}" data-state="${i === 0 ? 'doing' : 'todo'}"><span class="mark" aria-hidden="true"></span><span>${esc(step)}</span></li>`).join('')
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Slatebox</title>
<link rel="stylesheet" href="${esc(fonts)}">
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f5ef; color: #1b1f1d;
    font: 16px/1.45 Manrope, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { width: min(420px, calc(100vw - 32px)); background: #fffef8; border: 1px solid #e1e3d6; border-radius: 16px; padding: 28px 28px 24px; box-shadow: 0 12px 40px rgba(27, 31, 29, .08); }
  .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; font-weight: 700; font-size: 18px; }
  .brand img { width: 32px; height: 32px; }
  h1 { font-size: 20px; margin: 0 0 14px; font-weight: 700; }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  li { display: flex; align-items: center; gap: 10px; color: #6b716c; }
  li[data-state="doing"] { color: #1b1f1d; font-weight: 600; }
  li[data-state="done"] { color: #1b1f1d; }
  .mark { width: 18px; height: 18px; border-radius: 50%; border: 2px solid #c9ccbf; flex: none; position: relative; }
  li[data-state="doing"] .mark { border-color: #c9ccbf; border-top-color: #44614f; animation: spin .8s linear infinite; }
  li[data-state="done"] .mark { border-color: #44614f; background: #44614f; }
  li[data-state="done"] .mark::after { content: ""; position: absolute; left: 4px; top: 1px; width: 5px; height: 9px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { li[data-state="doing"] .mark { animation: none; border-color: #44614f; } }
  .failed { display: none; margin-top: 4px; }
  body[data-state="failed"] ol { display: none; }
  body[data-state="failed"] .failed { display: block; }
  .failed p { margin: 0 0 8px; }
  .hint { color: #6b716c; font-size: 14px; }
  .slow { display: none; margin: 14px 0 0; }
  body[data-slow] .slow { display: block; }
  body[data-state="failed"] .slow { display: none; }
  .failed a { color: inherit; font-weight: 600; word-break: break-all; }
  button { margin-top: 10px; font: inherit; font-weight: 600; padding: 8px 18px; border-radius: 999px; border: 0; background: #44614f; color: #fff; cursor: pointer; }
  @media (prefers-color-scheme: dark) {
    body { background: #18221d; color: #eef0e8; }
    main { background: #23362d; border-color: #3a5244; }
    li, .hint { color: #a9b3ab; }
    li[data-state="doing"], li[data-state="done"] { color: #eef0e8; }
    li[data-state="done"] .mark, li[data-state="doing"] .mark { border-top-color: #9cc4a8; }
    li[data-state="done"] .mark { background: #6f9c7d; border-color: #6f9c7d; }
    button { background: #9cc4a8; color: #18221d; }
  }
</style></head>
<body data-state="working">
<main aria-live="polite">
  <div class="brand"><img src="${esc(logo)}" alt=""><span>Slatebox</span></div>
  <h1 data-title>${esc(title)}</h1>
  <ol>${items}</ol>
  <p class="slow hint" data-slow-note>Still working. A large slate or a slow connection can take a minute; keep this tab open.</p>
  <div class="failed" role="alert">
    <p data-error></p>
    <p class="hint" data-hint></p>
    <p data-link-row hidden><a data-link target="_self" rel="noreferrer"></a></p>
    <button type="button" data-close>Close</button>
  </div>
</main>
</body></html>`
}

/**
 * Open a tab now, inside the click, showing `title` and its `steps`. Returns null when the browser
 * blocks it. The handle moves the steps on (`step(i)`: the steps before i done, i under way), opens
 * the result (`go(url)`: https only), goes on to a page of this app (`goHere(url, words)`: same origin, http or https),
 * says a failure (`fail(message, hint)`), or closes the tab.
 */
export const SLOW_MS = 20000

/**
 * A page of this app, to send a steps tab on to: the address resolved against this page's origin, kept only
 * when it stays on that origin (http on a local or self-hosted server, https in the cloud). Anything else
 * (another site, javascript:, a protocol-relative //host) -> null.
 */
export function sameOriginTarget(url, origin) {
  let base
  let target
  try { base = new URL(origin) } catch { return null }
  if (base.protocol !== 'https:' && base.protocol !== 'http:') return null
  try { target = new URL(url, base) } catch { return null }
  return target.origin === base.origin ? target.href : null
}

export function openExportWindow({ title, steps = [], win = globalThis.window, slowMs = SLOW_MS } = {}) {
  let tab = null
  try {
    tab = win?.open?.('', '_blank') ?? null
  } catch {
    tab = null
  }
  if (!tab) return null
  // The result page cannot reach back into the slate's page.
  try { tab.opener = null } catch { /* read-only in some browsers */ }
  const doc = () => {
    try { return tab.closed ? null : tab.document } catch { return null }
  }
  const write = () => {
    const d = doc()
    if (!d) return
    try {
      d.open()
      d.write(pendingPage({ title, steps, origin: win?.location?.origin || '' }))
      d.close()
      // Wired from here, not an inline handler: the tab keeps the slate page's content policy.
      d.querySelector('[data-close]')?.addEventListener('click', () => { try { tab.close() } catch { /* noop */ } })
    } catch { /* the tab went elsewhere */ }
  }
  write()
  let finished = false
  // A slow network or a large slate: the tab says it is still working, not just spin.
  let slowTimer = null
  try {
    slowTimer = setTimeout(() => {
      const d = doc()
      if (d && !finished) d.body?.setAttribute('data-slow', '')
    }, slowMs)
  } catch { slowTimer = null }
  // The slate's page closed (or reloaded) mid-export: the export is gone with it, so the tab says so
  // instead of spinning for ever.
  const onPageHide = () => handle.fail('The slate\'s page closed before the export finished.', 'Close this tab, open the slate again and choose Export once more.')
  try { win?.addEventListener?.('pagehide', onPageHide) } catch { /* noop */ }
  const settle = () => {
    finished = true
    if (slowTimer) clearTimeout(slowTimer)
    try { win?.removeEventListener?.('pagehide', onPageHide) } catch { /* noop */ }
  }
  const handle = {
    window: tab,
    get closed() { return Boolean(tab.closed) },
    step(index) {
      const d = doc()
      if (!d || finished) return
      d.querySelectorAll('li[data-step]').forEach((li) => {
        const i = Number(li.getAttribute('data-step'))
        li.setAttribute('data-state', i < index ? 'done' : i === index ? 'doing' : 'todo')
      })
    },
    go(url) {
      if (tab.closed) {
        settle()
        return false
      }
      let target
      try { target = new URL(url) } catch { target = null }
      if (!target || target.protocol !== 'https:') {
        handle.fail('The export finished, but its address could not be opened here.')
        return false
      }
      handle.step(steps.length)
      settle()
      try {
        tab.location.replace(target.href)
        return true
      } catch {
        // Never left on the steps: the result is ready, so the tab links to it.
        finished = false
        handle.fail('The export finished, but this tab could not open it.', 'Open it from the link below.', target.href)
        return false
      }
    },
    // On to a page of this app (Integrations, a slate), never another site; the words say what was being opened.
    goHere(url, { failed = 'This page could not be opened here.', hint = 'Close this tab and try again. Your slate is unchanged.' } = {}) {
      if (tab.closed) {
        settle()
        return false
      }
      const href = sameOriginTarget(url, win?.location?.origin || '')
      if (!href) {
        handle.fail(failed, hint)
        return false
      }
      handle.step(steps.length)
      settle()
      try {
        tab.location.replace(href)
        return true
      } catch {
        finished = false
        handle.fail(failed, 'Open it from the link below.', href)
        return false
      }
    },
    fail(message, hint = 'Close this tab and try again from Export in the slate menu. Your slate is unchanged.', link = null) {
      const d = doc()
      if (!d || finished) return
      settle()
      d.body?.setAttribute('data-state', 'failed')
      const title = d.querySelector('[data-title]')
      if (title) title.textContent = 'That did not work'
      const error = d.querySelector('[data-error]')
      if (error) error.textContent = message || 'The export did not finish.'
      const tip = d.querySelector('[data-hint]')
      if (tip) tip.textContent = hint || ''
      let href = null
      try { href = link && (new URL(link).protocol === 'https:' ? new URL(link).href : sameOriginTarget(link, win?.location?.origin || '')) } catch { href = null }
      const anchor = d.querySelector('[data-link]')
      if (anchor && href) {
        anchor.setAttribute('href', href)
        anchor.textContent = href
        d.querySelector('[data-link-row]')?.removeAttribute('hidden')
      }
      try { d.title = 'That did not work · Slatebox' } catch { /* noop */ }
    },
    close() {
      settle()
      try { if (!tab.closed) tab.close() } catch { /* noop */ }
    },
  }
  return handle
}
