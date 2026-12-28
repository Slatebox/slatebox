// A picture this app serves itself is read from where the app keeps it (server/common/stored-picture.mjs), for the
// editable PowerPoint file: a self-hosted server's own address is often one the public-address fetch rightly refuses.
// Run: node --test scripts/stored-picture.test.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createPublicPictureReader, createStoredPictureReader, StoredPictureError } from '../web/app/server/common/stored-picture.mjs'

function reader({ app = 'http://slates.lan:3000/', base = `${app}files/`, more = {} } = {}) {
  const asked = []
  const got = (kind) => async (name) => { asked.push([kind, name]); return Buffer.from(`${kind}:${name}`) }
  const read = createStoredPictureReader({
    appUrl: () => app, keyOf: (url) => (url.startsWith(base) && /^[\w/-]+\.\w{2,4}$/.test(url.slice(base.length)) ? url.slice(base.length) : null),
    readFile: got('file'), cachedImage: got('cached'), vendorIcon: got('icon'), poster: got('poster'), ...more,
  })
  return { read, asked }
}

test('every address the app serves pictures at, by its path or in full, is read from storage', async () => {
  const { read, asked } = reader()
  for (const url of ['/files/2026/a.png', 'http://slates.lan:3000/files/2026/a.png', 'http://slates.lan:3000/files/2026/a.png?v=2', '/sbimages/logo%20one.png', '/sbimages/icons/aws-icons/ec2.svg', '/sbimages/media-posters/youtube/abcdefghijk.jpg']) assert.ok(Buffer.isBuffer(await read(url)), url)
  assert.deepEqual(asked, [['file', '2026/a.png'], ['file', '2026/a.png'], ['file', '2026/a.png'], ['cached', 'logo one.png'], ['icon', '/sbimages/icons/aws-icons/ec2.svg'], ['poster', 'abcdefghijk']])
  const cloud = reader({ app: 'https://app.example/', base: 'https://files.example/' })
  await cloud.read('https://files.example/2026/a.png')
  assert.deepEqual(cloud.asked, [['file', '2026/a.png']], 'a bucket has its own address')
})

test('any other address is not this reader\'s: null, for the guarded fetch', async () => {
  const { read, asked } = reader()
  for (const url of ['https://cdn.example/a.png', 'http://localhost/a.png', '//evil.example/files/a.png', 'http://slates.lan:3000.evil.example/files/a.png', 'data:image/png;base64,AA', '', null, 'x'.repeat(5000)]) assert.equal(await read(url), null, String(url).slice(0, 60))
  assert.deepEqual(asked, [])
})

test('a page of the app that is no picture, a missing file and a file too large are refused in words', async () => {
  const { read } = reader({ more: { readFile: async (key) => (/gone/.test(key) ? null : Buffer.alloc(9 * 1024 * 1024)), cachedImage: async () => { throw new Error('mongo down') } } })
  const says = async (url, words) => assert.rejects(read(url), (e) => e instanceof StoredPictureError && words.test(e.message), url)
  await says('/api/v1/slates', /not a picture on this server/)
  await says('/files/../settings.json', /not a picture on this server/)
  await says('/files/2026/gone.png', /no longer stored/)
  await says('/files/2026/big.png', /larger than 8 MB/)
  await says('/sbimages/a.png', /could not be read/)
})

test('a shared link\'s file is not read here: only the link\'s own address sends it, while the link is on', async () => {
  const { read, asked } = reader()
  for (const url of [`/files/shared/${'a1B2'.repeat(8)}.png`, `http://slates.lan:3000/files/shared/${'a1B2'.repeat(8)}.svg`]) await assert.rejects(read(url), (e) => e instanceof StoredPictureError && /no longer stored/.test(e.message), url)
  assert.deepEqual(asked, [], 'the store is not even asked')
})

test('the app hands its own stores to the export, and the public fetch is what it was', () => {
  const mount = readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8')
  assert.match(mount, /readStoredPicture: createStoredPictureReader\(\{[\s\S]{0,200}keyOf: storedFileKey,\s+readFile: readStoredObject,/)
  const fetch = readFileSync(new URL('../web/app/server/common/safe-fetch.mjs', import.meta.url), 'utf8')
  assert.match(fetch, /if \(url\.protocol !== 'https:'\) throw/)
  assert.match(fetch, /IMAGE_TYPES = \['image\/png', 'image\/jpeg', 'image\/gif', 'image\/webp'\]/)
})

test('one of the app\'s own pictures is read from the folder it serves; nothing else in or around it is', async () => {
  const home = mkdtempSync(join(tmpdir(), 'sb-public-'))
  const folder = join(home, 'public')
  mkdirSync(join(folder, 'images/.kept'), { recursive: true })
  for (const [name, words] of [['public/images/logo.png', 'logo'], ['public/images/.kept/a.png', 'hidden'], ['public/config.json', 'json'], ['secret.png', 'secret'], ['public/images/large.png', 'x'.repeat(9 * 1024 * 1024)]]) writeFileSync(join(home, name), words)
  symlinkSync(join(home, 'secret.png'), join(folder, 'images/way-out.png'))
  const { read } = reader({ more: { publicPicture: createPublicPictureReader(() => folder) } })
  for (const url of ['/images/logo.png', 'http://slates.lan:3000/images/logo.png?v=3']) assert.equal(String(await read(url)), 'logo', url)
  for (const url of ['/config.json', '/images/none.png', '/images', '/images/.kept/a.png', '/images/../../secret.png', '/images/%2e%2e/%2e%2e/secret.png', '/images/..%2f..%2fsecret.png', '/images/way-out.png', '/api/v1/slates'])
    await assert.rejects(read(url), (e) => e instanceof StoredPictureError && /not a picture on this server/.test(e.message), url)
  await assert.rejects(read('/images/large.png'), /larger than 8 MB/)
  assert.equal(await read('https://cdn.example/images/logo.png'), null, 'another site\'s address is not this app\'s')
  const lost = reader({ more: { publicPicture: createPublicPictureReader(() => null) } })
  await assert.rejects(lost.read('/images/logo.png'), /not a picture on this server/)
})

test('the app\'s own logo is found where the server looks for its public files', async () => {
  const { dirname } = await import('node:path')
  const { findFontsDir } = await import('../web/app/server/infographics/export.mjs')
  const bytes = await createPublicPictureReader(() => dirname(findFontsDir()))('/images/slatebox_logo.png', 8 * 1024 * 1024)
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG')
  assert.match(readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8'), /publicPicture: createPublicPictureReader\(/)
})
