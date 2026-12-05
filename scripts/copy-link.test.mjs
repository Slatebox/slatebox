// Copy link on a slate (growth tick 29): on the owner's private slate it opens Share at its copy step (Copy edit link,
// Copy view link, saying the slate becomes unlisted), so the link sent opens; everywhere else it copies a link that
// opens (the Share dialog's own link where the owner has one). imports/api/common/copy-link.mjs, CanvasToolbar.jsx,
// SlateSharing.jsx, the walkthrough link copies.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { COPY_LINK_WORDS, COPY_SOURCE, copiedWords, copyLinkPlan, ownLinkKey, slateLinkUrl } from '../web/app/imports/api/common/copy-link.mjs'
import { SHARE_SOURCES, stepSource } from '../web/app/imports/api/common/growth.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const PRIVATE = { isPrivate: true, isUnlisted: false, isPublic: false }
const UNLISTED = { isPrivate: false, isUnlisted: true, isPublic: false }
const PUBLIC = { isPrivate: false, isUnlisted: false, isPublic: true }

test('copyLinkPlan: the owner\'s private slate opens Share; anyone else on a private slate is told; the rest copy', () => {
  assert.equal(copyLinkPlan({ owner: true, privacy: PRIVATE }), 'share')
  assert.equal(copyLinkPlan({ owner: false, privacy: PRIVATE }), 'copy-private')
  for (const privacy of [UNLISTED, PUBLIC]) {
    assert.equal(copyLinkPlan({ owner: true, privacy }), 'copy')
    assert.equal(copyLinkPlan({ owner: false, privacy }), 'copy')
  }
  // a slate whose sharing is not known yet is not treated as private (nothing is changed on a guess)
  for (const privacy of [null, undefined, {}, { isPrivate: false }]) assert.equal(copyLinkPlan({ owner: true, privacy }), 'copy')
  // muddled flags: only a slate that is private and nothing else counts as private
  assert.equal(copyLinkPlan({ owner: true, privacy: { isPrivate: true, isUnlisted: true } }), 'copy')
  assert.equal(copyLinkPlan(), 'copy')
})

test('ownLinkKey: the Share dialog\'s own link for an unlisted or public slate, never a teammate\'s or a private one', () => {
  const general = { _id: 's1', slateId: 's1', type: 'unlisted', accessKey: 'Key12345', slateAccessPermissionId: 'EDIT' }
  const member = { _id: 'private_u2_s1', slateId: 's1', type: 'private', userId: 'u2', accessKey: 'Mem12345' }
  const other = { _id: 's2', slateId: 's2', type: 'unlisted', accessKey: 'Oth12345' }
  assert.equal(ownLinkKey([member, other, general], 's1', 'unlisted'), 'Key12345')
  // the link must be of the slate's visibility: a public slate does not hand out an old unlisted key
  assert.equal(ownLinkKey([general], 's1', 'public'), null)
  assert.equal(ownLinkKey([{ ...general, type: 'public' }], 's1', 'public'), 'Key12345')
  // an older general link row (not keyed by the slate id) still counts
  assert.equal(ownLinkKey([{ _id: 'x', slateId: 's1', type: 'unlisted', accessKey: 'Old12345' }], 's1', 'unlisted'), 'Old12345')
  // a private slate, a teammate's own grant, nothing held, bad input: no key
  assert.equal(ownLinkKey([general], 's1', 'private'), null)
  assert.equal(ownLinkKey([member], 's1', 'unlisted'), null)
  assert.equal(ownLinkKey([], 's1', 'unlisted'), null)
  assert.equal(ownLinkKey(null, 's1', 'unlisted'), null)
  assert.equal(ownLinkKey([general], null, 'unlisted'), null)
})

test('slateLinkUrl: the slate\'s own /canvas/<key> link where there is one, else the address', () => {
  const href = 'https://app.slatebox.com/canvas/abc123'
  assert.equal(slateLinkUrl({ accessKey: 'Key12345', href, origin: 'https://app.slatebox.com' }), 'https://app.slatebox.com/canvas/Key12345')
  assert.equal(slateLinkUrl({ accessKey: null, href, origin: 'https://app.slatebox.com' }), href)
  assert.equal(slateLinkUrl({ accessKey: '../x', href, origin: 'https://app.slatebox.com' }), href)
})

test('the words: say the slate becomes unlisted and who can open it; plain, US spelling, no "AI"', () => {
  assert.equal(COPY_LINK_WORDS.edit, 'Copy edit link')
  assert.equal(COPY_LINK_WORDS.view, 'Copy view link')
  assert.match(COPY_LINK_WORDS.body, /becomes unlisted/)
  assert.match(COPY_LINK_WORDS.privateCopied, /private/)
  assert.equal(copiedWords('EDIT'), 'Edit link copied. This slate is now unlisted: anyone with the link can edit it.')
  assert.equal(copiedWords('READ'), 'View link copied. This slate is now unlisted: anyone with the link can view it.')
  assert.equal(copiedWords('EDIT', false), 'This slate is now unlisted: anyone with the link can edit it. Select the link and copy it.')
  for (const line of [...Object.values(COPY_LINK_WORDS), copiedWords('EDIT'), copiedWords('READ', false)]) {
    assert.doesNotMatch(line, /\bAI\b|!|colour|organis|behaviour|favourite/i, line)
  }
})

test('menu-copy is a known share source, counted with a first share', () => {
  assert.equal(COPY_SOURCE, 'menu-copy')
  assert.ok(SHARE_SOURCES.includes('menu-copy'))
  assert.equal(stepSource('share', 'menu-copy'), 'menu-copy')
  assert.equal(stepSource('invite', 'menu-copy'), null)
})

test('the slate menu: Copy link plans first; on the owner\'s private slate it opens Share at its copy step', () => {
  const bar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(bar, /const copyPlan = copyLinkPlan\(\{ owner, privacy \}\)/)
  assert.match(bar, /if \(copyPlan === 'share'\) \{ setShareAsk\(COPY_SOURCE\); openShare\(\); return \}/)
  // never the bare address where the owner has a link of their own; the address otherwise
  assert.match(bar, /slateLinkUrl\(\{ accessKey: ownKey, href: window\.location\.href, origin: window\.location\.origin \}\)/)
  assert.match(bar, /copyPlan === 'copy-private' \? COPY_LINK_WORDS\.privateCopied : COPY_LINK_WORDS\.copied/)
  // the old dead copy of the address on every slate is gone
  assert.doesNotMatch(bar, /navigator\.clipboard\.writeText\(window\.location\.href\)/)
  // one item on a wide screen and in a phone's slate sheet (the same list), and the header's button runs the same copy
  assert.match(bar, /\{ key: 'link', label: 'Copy link', hint: copyPlan === 'share' \? [^,]+, icon: <LinkIcon \/>, run: copyLink \}/)
  assert.match(bar, /startIcon=\{<LinkIcon \/>\} onClick=\{copyLink\}>Copy link<\/Button>/)
})

test('the Share dialog\'s copy step: one press makes the unlisted link, copies it, says so, counted as menu-copy', () => {
  const sharing = read('web/app/imports/ui/components/slate/SlateSharing.jsx')
  assert.match(sharing, /const copyAsked = shareAsk === COPY_SOURCE/)
  // the source is the caller's: Copy link's by default (the team step passes its own, team-start.test.mjs)
  assert.match(sharing, /async function copyNewLink\(nextPermission, source = COPY_SOURCE\)/)
  assert.match(sharing, /configureLink\('unlisted', nextPermission, source\)/)
  assert.match(sharing, /onClick=\{\(\) => copyNewLink\('EDIT'\)\}>\{COPY_LINK_WORDS\.edit\}/)
  assert.match(sharing, /onClick=\{\(\) => copyNewLink\('READ'\)\}>\{COPY_LINK_WORDS\.view\}/)
  // copied inside the press where the browser can wait for the link; the link shown to copy by hand otherwise
  assert.match(sharing, /new window\.ClipboardItem\(\{ 'text\/plain': made\.then/)
  assert.match(sharing, /setCopied\(\{ words: copiedWords\(nextPermission, false\), url, manual: true \}\)/)
  // configureLink hands back the server's answer (the link's key) and still reads as true to its other callers
  assert.match(sharing, /return answer \|\| true/)
  // the step shows instead of the plain Create edit link, which stays for a Share opened any other way
  assert.match(sharing, /\{!copyAsked && !teamAsked && visibility === 'private' && expandedPanel === 'private' && <Box/)
  assert.match(sharing, /configureLink\('unlisted', 'EDIT', 'dialog-quick'\)/)
  // closing forgets why it was opened
  assert.match(sharing, /setShareAsk\(null\)\n\s*setCopied\(null\)\n\s*setOpenShareDialog\(false\)/)
  assert.match(sharing, /useEffect\(\(\) => \{ if \(!openShareDialog\) \{ setShareAsk\(null\); setCopied\(null\) \} \}, \[openShareDialog\]\)/)
  assert.match(read('web/app/imports/ui/jotai/atoms.js'), /export const shareDialogAsk = atom\(null\)/)
})

test('walkthrough links on a private slate say who they open for', () => {
  for (const file of ['useWalkthroughs.jsx', 'WalkthroughRecorder.jsx']) {
    const src = read('web/app/imports/ui/components/walkthroughs/' + file)
    assert.match(src, /const closed = useAtomValue\(slatePrivacy\)\?\.isPrivate === true/, file)
    assert.match(src, /closed \? COPY_LINK_WORDS\.walkthroughPrivate : 'Link copied'/, file)
  }
})

test('the other copy-link spots already copy a link that opens (audited in tick 29)', () => {
  // a project's link is copied only once it exists and lets someone in
  const project = read('web/app/imports/ui/components/projects/ProjectShareDialog.jsx')
  assert.match(project, /\{link\.role !== 'none' && linkUrl && \(/)
  // a presentation is shared only once a version is published (its player opens for anyone)
  const deck = read('web/app/imports/ui/components/presentations/presentationShare.mjs')
  assert.match(deck, /if \(!published\) return null/)
  // the Bring a teammate card makes the edit link it copies
  assert.match(read('web/app/imports/ui/components/TeammateNudge.jsx'), /type: 'unlisted', permission: 'EDIT'/)
})
