// What a team's brand kit may hold (imports/api/common/team-style.mjs) and who may change it
// (server/methods/organization-settings-core.mjs): the team's owner and admins, one checked shape for each kind of item.
import test from 'node:test'
import assert from 'node:assert/strict'
import { barColors, plainSetting } from '../web/app/imports/api/common/team-style.mjs'
import { plainColor, plainFont } from '../web/app/imports/api/common/svg-values.mjs'
import { ADMINS_ONLY, createOrganizationSettings, playerLogo } from '../web/app/server/methods/organization-settings-core.mjs'
import { inFileStore, uploaderOf } from '../web/app/server/common/upload-keys.mjs'
import { cleanPreset } from '../web/app/imports/ui/components/brand/brandKit.mjs'

// Values that are not one color or one name, in every kind a caller can send.
const ODD = ['red;x:y', 'red}a{b:c', 'url(//elsewhere.example/x)', 'x"}a{b:c', 'a<b', 'a\\62', 'red/**/', ['red'], ['red;x:y'], { color: 'red' }, { toString: null }, 7, true, () => 'red']

test('one color, or null, whatever is sent', () => {
  for (const value of ODD) {
    assert.equal(plainColor(value), null)
    assert.equal(plainColor(value, '#999'), '#999')
    assert.deepEqual(barColors({ presentationMenuBgColorKey: value, presentationControlsColorKey: value }), { presentationMenuBgColorKey: null, presentationControlsColorKey: null })
  }
  assert.deepEqual(barColors({ presentationMenuBgColorKey: '#1f2a26', presentationControlsColorKey: ' rgb(1, 2, 3) ' }), { presentationMenuBgColorKey: '#1f2a26', presentationControlsColorKey: 'rgb(1, 2, 3)' })
  for (const none of [undefined, null, 'x', []]) assert.deepEqual(barColors(none), { presentationMenuBgColorKey: null, presentationControlsColorKey: null })
})

test('font names keep what real names have', () => {
  for (const name of ['Times New Roman', 'IBM Plex Mono', 'Source Sans 3', 'Noto Sans-Light', "O'Reilly Sans", 'Müller', 'ヒラギノ角ゴ Pro W3', '微软雅黑', 'नोटो सान्स', 'خط', 'A&B', 'U.S. 101']) {
    assert.equal(plainFont(name), name)
    assert.equal(plainSetting('preset', { categoryFont: name }).categoryFont, name)
  }
  for (const value of ODD.filter((v) => typeof v !== 'string' || /["{}<>;()\\/]/.test(v))) {
    assert.equal(plainFont(value), 'inherit')
    assert.equal(plainSetting('preset', { categoryFont: value, noteFont: value }).noteFont, null)
    assert.equal(plainSetting('typography', { name: 'Headings', value }).value, null)
  }
  // a list of families, as the older page stored them: the first
  assert.equal(plainSetting('typography', { name: 'Headings', value: '"Lora", serif' }).value, 'Lora')
})

test('a style keeps every key the page writes and nothing else', () => {
  const kept = {
    background: { activeType: 'gradient', colorValue: null, gradientConfig: { baseColorValue: '#112233', gradientColorCount: 2, gradientType: 'radial', gradientStrategy: 'shades', gradientColors: ['#112233', '#445566'] } },
    categoryStyles: [{ backgroundColor: '#112233', foregroundColor: '#ffffff' }], noteStyles: [], categoryFont: 'Lora', categoryFontSize: 28, noteFont: null, noteFontSize: null,
    presentationMenuBgColorKey: '#112233', presentationControlsColorKey: null,
  }
  assert.deepEqual(plainSetting('preset', kept), kept)
  assert.deepEqual(plainSetting('preset', cleanPreset(kept)), cleanPreset(kept), 'what the page sends is stored as it is')
  for (const value of ODD) {
    const odd = plainSetting('preset', {
      background: { activeType: value, colorValue: value, gradientConfig: { baseColorValue: value, gradientColorCount: value, gradientType: value, gradientStrategy: value, gradientColors: [value, '#445566'] } },
      categoryStyles: [{ backgroundColor: value, foregroundColor: '#ffffff' }, { backgroundColor: '#112233', foregroundColor: value }], noteStyles: value, extra: value,
    })
    assert.equal(odd.background.colorValue, null)
    assert.deepEqual(odd.background.gradientConfig.gradientColors, ['#445566'])
    assert.deepEqual([odd.background.activeType, odd.background.gradientConfig.gradientType], ['color', 'radial'])
    assert.deepEqual(odd.categoryStyles, [{ backgroundColor: '#112233', foregroundColor: null }])
    assert.deepEqual(odd.noteStyles, [])
    assert.ok(!('extra' in odd))
  }
  assert.deepEqual(plainSetting('color', { name: 'Ink', value: '#111111', role: 'primary', more: 1 }), { name: 'Ink', value: '#111111', role: 'primary' })
  assert.deepEqual(plainSetting('color', { name: ['x'], value: 'red;x:y', role: 'other' }), { name: '', value: null, role: null })
  for (const value of ['x', ['x'], 7, null]) assert.equal(plainSetting('preset', value), null)
  assert.equal(plainSetting('constructor', {}), null)
})

// ---- who may, on a store in memory ----
const id = (letter) => letter.repeat(17)
const [OWNER, ADMIN, MEMBER, GUEST, OTHER] = ['o', 'a', 'm', 'g', 'x'].map(id)
const PEOPLE = {
  [OWNER]: { orgId: 'team', isOrgOwner: true, isAdmin: true }, [ADMIN]: { orgId: 'team', isAdmin: true }, [MEMBER]: { orgId: 'team', isAdmin: false },
  [GUEST]: { orgId: undefined, isAdmin: false }, [OTHER]: { orgId: 'elsewhere', isAdmin: true },
}
const FILES = 'https://files.example/'
const upload = (who, ext = 'png') => `${FILES}2026/12/21/u_${who}_${id('f')}.${ext}`

function world(rows = []) {
  const docs = structuredClone(rows)
  const hit = (doc, query) => Object.entries(query).every(([path, want]) => path.split('.').reduce((at, key) => at?.[key], doc) === want)
  const settings = {
    findOneAsync: async (query) => docs.find((doc) => hit(doc, query)),
    updateAsync: async (query, { $set }) => { Object.assign(docs.find((doc) => hit(doc, query)), $set); return 1 },
    insertAsync: async (doc) => { docs.push({ _id: `new${docs.length}`, ...doc }); return docs.at(-1)._id },
    removeAsync: async (query) => { const at = docs.findIndex((doc) => hit(doc, query)); if (at < 0) return 0; docs.splice(at, 1); return 1 },
  }
  const kit = createOrganizationSettings({
    settings,
    teamPerson: async (userId, orgId) => { const p = PEOPLE[userId]; return p && (orgId === undefined || p.orgId === orgId) ? p : null },
    storedFileKey: (url) => (String(url).startsWith(FILES) ? url.slice(FILES.length) : null),
    refuse: (code, reason) => Object.assign(new Error(reason), { code }),
  })
  return { docs, kit }
}
const preset = (value = { presentationMenuBgColorKey: '#112233' }) => ({ _id: 'p1', type: 'preset', intentionId: 'default', orgId: 'team', value })

test('the owner and an admin change the kit; a member, a guest, another team and nobody signed in do not', async () => {
  for (const who of [OWNER, ADMIN]) {
    const { docs, kit } = world()
    assert.equal(await kit.save(who, preset()), 'p1')
    assert.equal(docs[0].value.presentationMenuBgColorKey, '#112233')
    assert.equal(await kit.save(who, { ...preset({ presentationMenuBgColorKey: '#445566' }) }), 'p1')
    assert.equal(docs.length, 1)
    assert.equal(docs[0].value.presentationMenuBgColorKey, '#445566')
    for (const orgId of ['elsewhere', null]) await assert.rejects(kit.deletePreset(who, { intentionId: 'default', orgId }), { code: 'team_switched' })
    await assert.rejects(kit.deletePreset(who, { intentionId: 'default' }), { code: 'team_not_named' })
    assert.equal(docs.length, 1)
    await kit.deletePreset(who, { intentionId: 'default', orgId: 'team' })
    assert.equal(docs.length, 0)
    await kit.deletePreset(who, { intentionId: 'default', orgId: 'team' }) // (none left: nothing to do)
  }
  for (const who of [MEMBER, GUEST, OTHER, undefined, null, id('z')]) {
    const { docs, kit } = world([preset()])
    const refusal = { code: who === OTHER ? 'team_switched' : 'not-authorized' }
    await assert.rejects(kit.save(who, preset({ presentationMenuBgColorKey: '#000000' })), refusal)
    await assert.rejects(kit.save(who, { type: 'color', orgId: 'team', value: { name: 'x', value: '#000000' } }), refusal)
    await assert.rejects(kit.deletePreset(who, { intentionId: 'default', orgId: 'team' }), refusal)
    if (who === OTHER) await kit.deletePreset(who, { intentionId: 'default', orgId: 'elsewhere' }) // their own team's, which has none
    assert.deepEqual(docs, [preset()])
  }
  await assert.rejects(world().kit.save(MEMBER, preset()), { message: ADMINS_ONLY })
})

test('what an admin sends is stored as plain values, and an item stays the kind it is', async () => {
  const { docs, kit } = world([preset()])
  for (const value of ODD.filter((v) => typeof v !== 'function')) {
    await kit.save(ADMIN, preset({ presentationMenuBgColorKey: value, presentationControlsColorKey: value, categoryFont: value === true || value === 7 ? null : value }))
    assert.equal(docs[0].value.presentationMenuBgColorKey, null)
    assert.equal(docs[0].value.presentationControlsColorKey, null)
  }
  await assert.rejects(kit.save(ADMIN, { _id: 'p1', orgId: 'team', type: 'logo', value: { logoType: 'squareLogo', url: null } }), { code: 'invalid-setting' })
  await assert.rejects(kit.save(ADMIN, { orgId: 'team', type: 'anything', value: {} }), { code: 'invalid-setting' })
  // an item is taken off, and put back, by its id
  await kit.save(ADMIN, { _id: 'p1', orgId: 'team', deleted: true })
  assert.equal(docs[0].deleted, true)
  // another team's item under the same id is neither read nor changed
  const both = world([{ ...preset(), orgId: 'elsewhere' }])
  await assert.rejects(both.kit.save(ADMIN, preset()), { code: 'not-authorized' })
})

test('a logo is a picture the team uploaded', async () => {
  const logo = (url, more = {}) => ({ _id: 'l1', orgId: 'team', type: 'logo', value: { logoType: 'squareLogo', name: 'logo.png', url }, ...more })
  const { docs, kit } = world()
  await kit.save(ADMIN, logo(upload(ADMIN)))
  await kit.save(OWNER, logo(upload(MEMBER)))
  assert.equal(docs[0].value.url, upload(MEMBER))
  for (const url of ['https://elsewhere.example/x.png', '//elsewhere.example/x.png', 'data:image/png;base64,AA', upload(OTHER), upload(ADMIN, 'pdf'), `${FILES}2026/12/21/slate_1.png`, `${FILES}../x.png`]) {
    await assert.rejects(kit.save(ADMIN, logo(url)), { code: 'invalid-logo' }, url)
  }
  // taken off, and an older logo elsewhere stays as it is
  await kit.save(ADMIN, logo(null, { deleted: true }))
  assert.equal(docs[0].value.url, null)
  const older = world([logo('https://elsewhere.example/old.png')])
  await older.kit.save(ADMIN, logo('https://elsewhere.example/old.png', { deleted: false }))
  assert.equal(older.docs[0].value.url, 'https://elsewhere.example/old.png')
  assert.equal(uploaderOf(upload(ADMIN).slice(FILES.length)), ADMIN)
})

test('a logo is in the file store by the whole host of its address, whatever its file is called', () => {
  const CLOUD = 'https://files.slatebox.com', HOSTED = 'https://boards.example.com/files'
  for (const base of [CLOUD, `${CLOUD}/`]) {
    // the names uploads have had: today's, the file's own name in a dated folder, one before dated folders, and an
    // address made when the store's own was set with a slash at its end
    for (const path of ['/2026/12/21/u_aaaaaaaaaaaaaaaaa_bbbbbbbbbbbbbbbbb.png', '/2025/04/16/Logo_(1).PNG', '/2025/04/16/Büro_&_Co.jpeg', '/aBcDeFgHiJkLmNoPq.png', '//2025/04/16/logo.svg'])
      assert.equal(inFileStore(CLOUD + path, base), true, path)
    for (const url of ['https://files.slatebox.com.example/a.png', 'https://myfiles.slatebox.com/a.png', 'https://files-slatebox.com/a.png', 'https://files.slatebox.com@example.com/a.png', 'https://a:b@files.slatebox.com/a.png', 'https://files.slatebox.com:8443/a.png',
      'http://files.slatebox.com/a.png', '//files.slatebox.com/a.png', 'https://example.com/files.slatebox.com/a.png', 'https://assets.slatebox.com/a.png', 'https://cdn.slatebox.com/a.png', 'https://slatebox-images.s3.amazonaws.com/a.png', '/a.png', 'data:image/png;base64,AA', '', null, undefined, 7, {}])
      assert.equal(inFileStore(url, base), false, String(url))
  }
  assert.equal(inFileStore(`${HOSTED}/2026/12/21/a.png`, HOSTED), true)
  for (const url of ['https://boards.example.com/filesystem/a.png', 'https://boards.example.com/files/../a.png', 'https://boards.example.com/a.png', `${CLOUD}/a.png`]) assert.equal(inFileStore(url, HOSTED), false, url)
})

test('a player shows a logo of the file store, or an ordinary picture kept elsewhere, to everyone, and any other to the team only', async () => {
  const base = 'https://files.slatebox.com', own = `${base}/2025/04/16/Logo_(1).PNG`, elsewhere = 'https://example.com/logo.svg'
  const show = (url, viewer) => playerLogo(url, { base, orgId: 'team1', viewer: async () => viewer })
  const inTeam = [{ orgId: 'team1' }, { orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team1' }] }]
  const others = [null, undefined, {}, { orgId: 'team2' }, { orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team1', disabled: true }] }]
  for (const viewer of [...inTeam, ...others]) assert.equal(await show(own, viewer), own)
  for (const viewer of inTeam) assert.equal(await show(elsewhere, viewer), elsewhere)
  for (const viewer of others) assert.equal(await show(elsewhere, viewer), null, JSON.stringify(viewer))
  for (const url of ['https://example.com/logo.png', 'https://example.com/a/Logo%20(1).JPEG?v=2', 'https://example.com/l.jpg', 'https://example.com/l.webp', 'https://example.com/l.gif#x'])
    for (const viewer of [...inTeam, ...others]) assert.equal(await show(url, viewer), url)
  for (const url of ['http://example.com/logo.png', 'https://example.com/logo', 'https://example.com/logo.svg?a=.png', 'https://a:b@example.com/logo.png', 'javascript:0//a.png', 'data:image/png;base64,AA', '//example.com/logo.png'])
    for (const viewer of others) assert.equal(await show(url, viewer), null, url)
  for (const none of [undefined, null, '', 7, {}, [elsewhere]]) assert.equal(await show(none, inTeam[0]), null)
})
