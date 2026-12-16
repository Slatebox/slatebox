const test = require('node:test')
const assert = require('node:assert/strict')
const { start, stop, server, workspaceLink, LOCAL, CLOUD, IMAGE } = require('./runtime.cjs')

// In-memory Docker double. Never contact a real engine during unit tests.
function engine({ context = 'unix:///test', present = false, running = false, owner = '1', cached = true,
  setUp = true, link = LOCAL + '/setup/example', bind = '127.0.0.1' } = {}) {
  const calls = []
  const run = async args => {
    calls.push(args)
    const action = args[0]
    if (action === 'context') return context
    if (action === 'ps') return present ? 'c1' : ''
    if (action === 'inspect') {
      const ports = { '7070/tcp': [{ HostIp: bind, HostPort: '17770' }] }
      return [owner, IMAGE, running ? 'running' : 'exited', JSON.stringify(ports)].join(' ')
    }
    if (action === 'image') return cached ? 'installed' : ''
    if (action === 'pull') return ''
    if (action === 'run' || action === 'start') { present = true; running = true; return 'c1' }
    if (action === 'stop') { running = false; return '' }
    if (action === 'exec') return JSON.stringify(args.at(-1) === '--check' ? { setUp } : { url: link })
    throw Error('Unexpected Docker command')
  }
  return { calls, run, launch: () => start(() => {}, run, async () => true) }
}

test('normalizes a hostname and accepts only secure origins or local loopback', () => {
  assert.equal(server('  Boards.Team.Example:443/ '), 'https://boards.team.example')
  for (const url of [CLOUD, 'https://intranet:8010', 'http://localhost:7070', 'http://127.0.0.1', 'http://[::1]:8000']) {
    assert.equal(server(url), url)
  }
  for (const bad of ['', null, {}, 'javascript:alert(1)', 'ftp://localhost', 'http://example.test',
    'http://localhost.external.test', 'https://user:pass@host', 'https://host/login', 'https://host?token',
    'https://host#fragment', 'file:///etc/passwd', 'https://host\\path', LOCAL]) {
    assert.throws(() => server(bad))
  }
})

test('links cannot cross workspaces or use privileged protocols', () => {
  const link = CLOUD + '/login-link/example'
  assert.equal(workspaceLink(link, CLOUD), link)
  for (const bad of ['file:///secret', 'javascript:void(0)', 'blob:' + CLOUD + '/id',
    'https://user@app.slatebox.com/', CLOUD + '.fake/abc', LOCAL + '/setup/abc']) {
    assert.equal(workspaceLink(bad, CLOUD), null)
  }
})

test('first launch pulls a pinned image, binds only loopback and opens first account setup', async () => {
  const { launch, calls } = engine({ setUp: false, cached: false })
  assert.equal(await launch(), LOCAL + '/setup/example')
  assert.match(IMAGE, /@sha256:[a-f0-9]{64}$/)
  assert.deepEqual(calls.find(([cmd]) => cmd === 'pull'), ['pull', IMAGE])
  const create = calls.find(([cmd]) => cmd === 'run')
  assert.equal(create.at(-1), IMAGE)
  assert.equal(create[create.indexOf('--publish') + 1], '127.0.0.1:17770:7070')
  assert.equal(create[create.indexOf('--volume') + 1], 'slatebox-desktop-data:/data')
  assert.deepEqual(calls.at(-1), ['exec', 'c1', 'slatebox', 'setup-link', '--json'])
})

test('reopen, stop and restart preserve the installation and do not regenerate setup links', async () => {
  const { launch, calls, run } = engine({ present: true, running: true })
  assert.equal(await launch(), LOCAL + '/login')
  await stop(run)
  assert.equal(await launch(), LOCAL + '/login')
  assert.deepEqual(calls.filter(([cmd]) => ['run', 'pull', 'rm', 'start', 'stop'].includes(cmd)).map(a => a[0]), ['stop', 'start'])
  assert.equal(calls.some(args => args.includes('--json')), false)
})

test('declines a remote context, unrelated container, exposed port or unexpected setup URL', async () => {
  for (const options of [{ context: 'ssh://remote' }, { owner: 'unrelated' }, { bind: '0.0.0.0' }]) {
    const { launch, run, calls } = engine({ present: true, ...options })
    await assert.rejects(launch)
    await assert.rejects(() => stop(run))
    assert.ok(calls.every(([cmd]) => ['context', 'ps', 'inspect'].includes(cmd)))
  }
  await assert.rejects(engine({ setUp: false, link: CLOUD + '/setup/x' }).launch, /Unexpected setup/)
})
