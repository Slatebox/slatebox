// When a server is too busy to answer, a new visitor gets a small "busy" page that tries again by
// itself, instead of a page that hangs. "Too busy" is the event loop's own delay: a healthy server
// answers its timers within tens of milliseconds; when the slowest 1% of the last window waited past
// lagMs twice in a row, new page loads are turned away until it falls back under half of that.
//
// Only page loads (a GET for HTML) are turned away. Everything a page that is already open needs
// (its live connection, its later code, the API, the agent endpoint, sign-in, webhooks, the health
// checks the cluster asks) is always served, so nobody at work on a slate is affected. lagMs 0 turns
// the page off (SLATEBOX_BUSY_LAG_MS=0).

const NEVER = /^\/(__meteor__|sockjs|websocket|api|mcp|oauth|\.well-known|livez|readyz|healthz|scim|sso|_oauth|cdn-cgi|universe|packages)(\/|$)/

/** Whether a request is a page load the busy page may answer. */
export function isPageLoad(req) {
  if (req.method !== 'GET') return false
  const path = (req.url || '').split('?')[0]
  if (NEVER.test(path)) return false
  if (/\.[a-z0-9]{1,8}$/i.test(path)) return false // a file
  const accept = String(req.headers?.accept || '')
  return /text\/html/i.test(accept)
}

/**
 * The gate: feed it one p99 event-loop delay per window (ms). Busy after `windows` windows over lagMs
 * in a row; calm again after one window under lagMs / 2.
 */
export function createBusyGate({ lagMs = 1000, windows = 2 } = {}) {
  let over = 0
  let busy = false
  return {
    sample(p99Ms) {
      if (!(lagMs > 0)) { busy = false; return busy }
      if (p99Ms > lagMs) over += 1
      else over = 0
      if (!busy && over >= windows) busy = true
      else if (busy && p99Ms < lagMs / 2) busy = false
      return busy
    },
    busy: () => busy,
  }
}

/** The busy page: no script beyond a reload, nothing loaded from elsewhere, tries again by itself. */
export function busyPage({ retrySeconds = 10 } = {}) {
  const wait = Math.max(3, Math.round(retrySeconds))
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Slatebox is busy</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:#111418;color:#e8eaed}
main{max-width:30rem;padding:2rem;text-align:center}
h1{font-size:1.4rem;margin:0 0 .5rem}
p{margin:.5rem 0;color:#b8bcc2}
a{color:#ffd54f}
</style>
</head>
<body>
<main>
<h1>Lots of people are opening Slatebox right now</h1>
<p>We will try again for you in <span id="s">${wait}</span> seconds.</p>
<p><a href="">Try now</a></p>
</main>
<script>
(function(){var n=${wait}+Math.floor(Math.random()*${wait});var s=document.getElementById('s');s.textContent=n;
var t=setInterval(function(){n-=1;s.textContent=Math.max(n,0);if(n<=0){clearInterval(t);location.reload()}},1000)})()
</script>
</body>
</html>
`
}

/** A raw handler answering page loads with the busy page while gate.busy(). */
export function busyHandler(gate, { retrySeconds = 10, onTurnedAway = () => {} } = {}) {
  const page = busyPage({ retrySeconds })
  return (req, res, next) => {
    if (!gate.busy() || !isPageLoad(req)) return next()
    onTurnedAway(req)
    res.writeHead(503, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(page),
      'Cache-Control': 'no-store',
      'Retry-After': String(retrySeconds),
    })
    res.end(page)
    return undefined
  }
}
