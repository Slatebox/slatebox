// The words and small rules of library packages in the browser (Download package, Upload a package, Get more from the
// Slatebox library). Pure: tested in scripts/library-package-ui.test.mjs.
import { LIBRARY_LICENSES, upstreamLine } from '../../../../api/common/library-model.mjs'

export const PACKAGE_UI_KINDS = Object.freeze(['component', 'slate', 'presentation', 'infographic', 'course'])
export const KIND_WORDS = Object.freeze({ component: 'Smart component', slate: 'Slate', presentation: 'Presentation', infographic: 'Infographic', course: 'Course' })

/** Whether an item's page offers Download package: a published component, slate, presentation or course. */
export const canDownloadPackage = (item) => Boolean(item && PACKAGE_UI_KINDS.includes(item.kind) && (!item.status || item.status === 'published'))

/** A package's file name: <title>-v<n>.slatebox.json. */
export function packageDownloadName(pkg) {
  const base = String(pkg?.item?.title || 'library-item').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'library-item'
  return `${base}-v${pkg?.item?.version ?? 1}.slatebox.json`
}

const day = (iso) => {
  const at = Date.parse(iso || '')
  return Number.isFinite(at) ? new Date(at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : ''
}

/** Where the list came from, in one line. */
export function sourceLine(answer) {
  if (!answer) return ''
  if (answer.source === 'cloud') return 'Live from the Slatebox library.'
  if (answer.source === 'cache') return `The Slatebox library can’t be reached just now. Showing the list from ${day(answer.fetchedAt)}.`
  if (answer.source === 'snapshot') {
    const built = answer.builtAt ? ` (from ${day(answer.builtAt)})` : ''
    return answer.reason === 'sync_off'
      ? `Getting more from the Slatebox library is off here, so this is the copy this server carries${built}.`
      : `The Slatebox library can’t be reached, so this is the copy this server carries${built}.`
  }
  return 'This server does not reach the Slatebox library.'
}

/** What a row of the list says it has here: nothing, a copy, or a copy with a newer version waiting. */
export function hereLine(entry) {
  if (!entry?.here) return null
  return entry.here.newer ? `A newer version is available (you have version ${entry.here.version}).` : 'Already on this server.'
}

export const licenseName = (id) => LIBRARY_LICENSES[id]?.name || id || ''
export { upstreamLine }

/** What a package file says about itself before it is brought in, or { problem }. */
export function readPackageFile(text) {
  let pkg
  try { pkg = JSON.parse(text) } catch { return { problem: 'This file is not a library package (it is not JSON).' } }
  if (pkg?.format !== 'slatebox-library-package') return { problem: 'This file is not a Slatebox library package.' }
  if (!PACKAGE_UI_KINDS.includes(pkg?.item?.kind)) return { problem: 'Only smart components, slates, presentations, infographics and courses can be brought in.' }
  let origin = ''
  try { origin = new URL(pkg.source?.origin).host } catch { origin = '' }
  return { pkg, title: pkg.item.title, kind: KIND_WORDS[pkg.item.kind], author: pkg.attribution?.author || '', license: licenseName(pkg.license?.id), origin, signed: Boolean(pkg.proof) }
}

// A course people made on Slatebox Cloud: its package carries answers, so Cloud gives it to a signed-in account only.
export const CLOUD_SIGN_IN = 'Sign in to Slatebox Cloud to copy this course.'
export const CLOUD_SIGN_IN_HOW = 'An administrator adds this server’s Slatebox Cloud account in Admin › Library. Or download the course’s package on app.slatebox.com while signed in, and upload it in My library.'

/** What a row of the Slatebox library says before Copy, when copying it needs this server's Slatebox Cloud account. */
export const signInLine = (entry, sync) => (entry?.signIn && !sync?.account?.set ? CLOUD_SIGN_IN : null)

/** The sentence a failed import or copy shows. */
export function importErrorText(error) {
  const code = error?.error || error?.code
  if (code === 'sign_in_to_use') return 'Sign up or sign in to bring library items into this server.'
  if (code === 'cloud_sign_in') return error?.reason && error.reason !== CLOUD_SIGN_IN ? error.reason : `${CLOUD_SIGN_IN} ${CLOUD_SIGN_IN_HOW}`
  if (code === 'sign_in_required') return 'Sign in to copy this course.'
  if (code === 'tampered') return 'This package was changed after it was made, so it was not brought in.'
  if (code === 'update_server' || code === 'unsupported_version') return 'This was made by a newer Slatebox. Ask your administrator to update this server.'
  if (code === 'library_unreachable') return error?.reason || 'The Slatebox library can’t be reached just now. Try again later.'
  if (code === 'withdrawn') return 'This item was taken out of the Slatebox library at its source.'
  return error?.reason || error?.message || 'This could not be brought in. Try again.'
}

/** Where a copy opens: a course's project, else its slate. */
export const copyPath = (made) => (made?.copy?.projectId ? `/projects/${made.copy.projectId}` : made?.copy?.shareId ? `/canvas/${made.copy.shareId}` : made?.slug ? `/library/${made.slug}` : '/library/mine')
