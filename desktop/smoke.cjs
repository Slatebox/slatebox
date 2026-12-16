// Optional launch and timing probe, using the repository's Playwright dev dependency.
// Requires an already configured self-hosted server with password login enabled.
const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
const { CLOUD, server } = require('./client/runtime.cjs')

async function check() {
  if (!process.argv[2] || !process.argv[3]) throw new Error('Usage: node smoke.cjs <executable> <server> [--compare-cloud]')
  const executablePath = resolve(process.argv[2])
  const selfHost = server(process.argv[3])
  const modes = process.argv.includes('--compare-cloud') ? ['server', 'cloud'] : ['server']
  const results = { server: [], cloud: [] }
  const profile = mkdtempSync(join(tmpdir(), 'slatebox-desktop-check-'))
  let app
  try {
    app = await _electron.launch({ executablePath, args: ['--user-data-dir=' + profile] })
    const picker = await app.firstWindow()
    await picker.click('#self')
    await picker.fill('#address', selfHost)
    const sample = async mode => {
      const button = picker.locator(mode === 'server' ? 'form button' : '[data-mode="cloud"]')
      await button.waitFor({ state: 'visible' })
      await button.evaluate(el => el.scrollIntoView({ block: 'center' }))
      await wait(190)
      const next = app.waitForEvent('window', { timeout: 30000 })
      const t = performance.now()
      await button.click()
      const p = await next
      await p.waitForSelector('#email', { timeout: 20000 })
      await p.waitForSelector('#password', { timeout: 5000 })
      await p.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(1)))))
      const elapsed = Math.round(performance.now() - t)
      assert.equal(new URL(p.url()).origin, mode === 'server' ? selfHost : CLOUD)
      assert.equal(await p.evaluate(() => typeof window.desktop), 'undefined')
      const prefs = await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().startsWith('http'))
        const { sandbox, nodeIntegration, contextIsolation } = w.webContents.getLastWebPreferences()
        return { sandbox, nodeIntegration, contextIsolation }
      })
      assert.deepEqual(prefs, { sandbox: true, nodeIntegration: false, contextIsolation: true })
      results[mode].push(elapsed)
      await p.close()
    }
    const n = modes.length === 1 ? 1 : 8
    for (let i = 0; i < n; i++) {
      for (const mode of i % 2 ? [...modes].reverse() : modes) await sample(mode)
    }
    for (const mode of modes) {
      const [cold, ...warm] = results[mode]
      const sorted = [...warm].sort((a, b) => a - b)
      console.log(mode, { firstMs: cold, ...(warm.length && { warmMs: warm, medianMs: sorted[Math.floor(sorted.length / 2)] }) })
    }
  } finally {
    await app?.close()
    rmSync(profile, { recursive: true, force: true })
  }
}
check().catch(err => { console.error(err.message); process.exitCode = 1 })
