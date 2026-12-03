// self-host/one-click: the 1-Click server image, the one-file server scripts and the app-platform
// templates. Plain files: node --test alone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const dir = join(root, 'self-host/one-click')
const read = path => readFileSync(join(dir, path), 'utf8')
const walk = d => readdirSync(join(dir, d)).flatMap(n => (statSync(join(dir, d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]))
// The files that run the container (the Railway notes and Umbrel's store manifest only describe it).
const templates = walk('apps').filter(p => !p.endsWith('README.md') && !p.endsWith('umbrel-app.yml'))
const { SETTINGS } = await import(join(root, 'self-host/rootfs/opt/slatebox/lib/settings.mjs'))
const { PINNED_TAG, PINNED_DIGEST } = await import(join(root, 'packages/slatebox/src/image.mjs'))

test('generated scripts and version stamps are up to date (run self-host/one-click/render.mjs)', () => {
  execFileSync(process.execPath, [join(dir, 'render.mjs'), '--check'], { stdio: 'pipe' })
})

test('every template runs the image the installer pins', () => {
  assert.match(read('apps/umbrel/slatebox/umbrel-app.yml'), new RegExp(`^version: "${PINNED_TAG.replace(/\./g, '\\.')}"$`, 'm'))
  for (const path of templates) {
    const text = read(path)
    const tags = [...text.matchAll(/ghcr\.io\/slatebox\/slatebox:([^\s"'<]+)/g)].map(m => m[1])
    if (path.includes('caprover')) assert.match(text, new RegExp(`defaultValue: "${PINNED_TAG.replace(/\./g, '\\.')}"`), path)
    else if (/docker-compose\.yml$/.test(path)) assert.deepEqual([...new Set(tags)], [`${PINNED_TAG}@${PINNED_DIGEST}`], `${path}: pinned by digest`)
    else assert.deepEqual([...new Set(tags)], [PINNED_TAG], path)
  }
})

test('templates use only settings the container accepts (an unknown one stops it)', () => {
  for (const path of templates) {
    for (const [name] of read(path).matchAll(/\bSLATEBOX_[A-Z0-9_]+/g)) {
      if (name === 'SLATEBOX_URL' || SETTINGS.includes(name)) continue
      assert.fail(`${path}: ${name} is not a container setting`)
    }
  }
})

test('templates keep /data, and leave updates to the platform', () => {
  for (const path of templates) {
    const text = read(path)
    assert.match(text, /\/data\b/, `${path}: no /data volume`)
    assert.match(text, /SLATEBOX_UPDATES\W+(value\W+)?notify|"SLATEBOX_UPDATES", "label": "Updates", "default": "notify"|Target="SLATEBOX_UPDATES"[^>]*>notify/, `${path}: SLATEBOX_UPDATES=notify`)
  }
})

test('the Portainer template is JSON', () => {
  const doc = JSON.parse(read('apps/portainer/templates.json'))
  assert.equal(doc.version, '3')
})

test('the login prompt and message name only installer commands that exist', () => {
  const cli = readFileSync(join(root, 'packages/slatebox/src/cli.mjs'), 'utf8')
  const commands = new Set([...cli.matchAll(/\{ name: '([a-z-]+)', usage:/g)].map(m => m[1]))
  for (const path of ['vm/shared/first-login.sh', 'vm/shared/motd.sh']) {
    for (const [, command] of read(path).matchAll(/slatebox ([a-z][a-z-]+)/g)) {
      if (command === 'installer') continue
      assert.ok(commands.has(command), `${path}: "slatebox ${command}" is not a command`)
    }
  }
})

test('the server scripts never print a secret or skip the firewall', () => {
  const host = read('vm/shared/install-host.sh')
  assert.match(host, /ufw --force enable/)
  assert.doesNotMatch(host, /set -x/)
  assert.doesNotMatch(read('vm/digitalocean/slatebox.pkr.hcl'), /api_token\s*=\s*"/)
})

test('the AWS stack boots the same cloud-init file, on an encrypted disk with IMDSv2', () => {
  const cfn = read('vm/aws/slatebox.cfn.yaml')
  const at = cfn.indexOf('        Fn::Base64: |\n')
  assert.ok(at > 0, 'no Fn::Base64 user data block')
  const body = cfn.slice(at).split('\n').slice(1)
  const userData = body.slice(0, body.findIndex(l => l && !l.startsWith('          '))).map(l => l.slice(10)).join('\n')
  assert.equal(`${userData.replace(/\n+$/, '')}\n`, read('vm/cloud-init.yaml'))
  assert.ok(Buffer.byteLength(userData) < 16384, 'EC2 user data is limited to 16 KB')
  assert.match(cfn, /Encrypted: true/)
  assert.match(cfn, /HttpTokens: required/)
  assert.match(cfn, /ubuntu\/server\/24\.04\/stable\/current\/amd64/)
})
