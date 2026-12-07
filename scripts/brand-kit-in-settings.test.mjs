// The brand kit lives in Team settings > Branding (owner, 2026-12-07: "we can just put the brand kit
// here, no need for its own sidebar link"): the editor itself is drawn in the Branding section, the
// sidebar has no Brand kit link, and the old /team/branding address redirects there with its query
// and #anchor kept. Who sees it and who changes it are as before: everyone in the team reads it,
// team admins change it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const app = (path) => readFileSync(new URL(`web/app/${path}`, root), 'utf8')
const EDITOR = 'imports/ui/components/brand/BrandKitEditor.jsx'
const model = () => import('../web/app/imports/ui/components/teams/team-settings-model.mjs')

test('the sidebar has no Brand kit link', () => {
  const main = app('imports/ui/Main.jsx')
  assert.doesNotMatch(main, /path: '\/team\/branding'/)
  assert.doesNotMatch(main, /title: 'Brand kit'/)
  // Team settings, where the kit is, stays in the sidebar for admins
  assert.match(main, /path: '\/team\/settings',/)
})

test('Team settings > Branding renders the brand kit editor itself, not a link away', () => {
  assert.ok(existsSync(new URL(`web/app/${EDITOR}`, root)), 'the editor is a component')
  assert.ok(!existsSync(new URL('web/app/imports/ui/pages/BrandingSettings.jsx', root)), 'no second brand kit page')
  const page = app('imports/ui/pages/TeamSettings.jsx')
  const branding = page.slice(page.indexOf("active === 'branding'"), page.indexOf("active === 'data'"))
  assert.match(branding, /<BrandKitEditor \/>/)
  assert.doesNotMatch(branding, /LinkRow|\/team\/branding/)
  assert.match(page, /const BrandKitEditor = React\.lazy\(\(\) => import\('\.\.\/components\/brand\/BrandKitEditor'\)\)/)
  // one editor: no page frame of its own inside Team settings' page
  const editor = app(EDITOR)
  assert.match(editor, /export default function BrandKitEditor\(/)
  assert.doesNotMatch(editor, /AppPage/)
  // everything the kit page had: logos, colors, the slate style (fonts, note colors, background,
  // presentation bar), the live preview and where the brand shows up
  for (const id of ['logos', 'colors', 'style', 'where']) assert.match(editor, new RegExp(`<Section id="${id}"`), id)
  assert.match(editor, /<BrandPreview /)
})

test('who reads and who changes the kit are unchanged: everyone in the team reads it, admins change it', async () => {
  const { teamSettingsSections } = await model()
  const ids = (list) => list.map((s) => s.id)
  assert.ok(ids(teamSettingsSections({ inTeam: true, admin: false, owner: false, billing: false })).includes('branding'), 'members read it')
  assert.ok(ids(teamSettingsSections({ inTeam: true, admin: true, owner: false, billing: false })).includes('branding'), 'admins change it')
  assert.deepEqual(teamSettingsSections({ inTeam: false, admin: true, owner: true, billing: true }), [])
  const editor = app(EDITOR)
  assert.match(editor, /AuthManager\.userHasClaim\(userId, \[CONSTANTS\.claims\.admin\._id\]\)/)
  assert.match(editor, /const editable = admin === true/)
  assert.match(editor, /Only team admins can change the brand kit/)
  // the server checks are the same calls as before
  assert.match(editor, /CONSTANTS\.methods\.organizationSettings\.save/)
})

test('the old /team/branding address redirects to Team settings > Branding, keeping its query and #anchor', async () => {
  const { BRANDING_SECTION_PATH, brandingRedirectPath } = await model()
  assert.equal(BRANDING_SECTION_PATH, '/team/settings?section=branding')
  assert.equal(brandingRedirectPath('', ''), '/team/settings?section=branding')
  assert.equal(brandingRedirectPath('?from=chat&x=1', '#colors'), '/team/settings?section=branding&from=chat&x=1#colors')
  assert.equal(brandingRedirectPath('?section=data&from=chat'), '/team/settings?section=branding&from=chat')
  assert.equal(brandingRedirectPath('', '#'), '/team/settings?section=branding')
  const routes = app('imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/team\/branding" element=\{<BrandingRedirect \/>\} \/>/)
  assert.match(routes, /function BrandingRedirect\(\) \{\n {2}const \{ search, hash \} = useLocation\(\)\n {2}return <Navigate to=\{brandingRedirectPath\(search, hash\)\} replace \/>/)
  assert.doesNotMatch(routes, /BrandingSettings/)
})

test('nothing in the app links to the old address or says the brand kit is in the sidebar', () => {
  let found = ''
  try {
    found = execFileSync('git', ['grep', '-nE', '/team/branding|Brand kit in the sidebar|Team settings, Brand kit', '--', 'web/app', 'packages', 'docs', ':!*generated*'], { cwd: fileURLToPath(root), encoding: 'utf8' })
  } catch (error) {
    if (error.status !== 1) throw error // 1: no line matched
  }
  const hits = found.split('\n').filter(Boolean)
    // the redirect itself, and comments that name the old address as the one that redirects
    .filter((line) => !/SBRoutes\.jsx:.*(path="\/team\/branding"|\/\/ \/team\/branding)/.test(line))
    .filter((line) => !/\/\/.*\/team\/branding (page )?redirects/.test(line))
    .filter((line) => !/team-settings-model\.mjs:.*(\/\/|\*).*\/team\/branding/.test(line))
  assert.deepEqual(hits, [])
  // Ask Slatebox's answer when there is no kit names where it is now
  assert.match(app('imports/api/common/brand-apply.mjs'), /sets one up in Team settings, Branding\./)
})
