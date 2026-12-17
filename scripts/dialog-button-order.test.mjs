// Every dialog's buttons in the platform's order (owner 2026-12-17: keep the convention, right-aligned, the main action
// last, and make sure every dialog follows it). A source check over the app and enterprise/: in a DialogActions row,
// no contained (main) button comes before another button. Review 2026-12-17 found two: Send feedback (Send to Slatebox
// before Send to your admin) and Move to Cloud's confirm (Make it live before Cancel, left-aligned).
// Run: node --test scripts/dialog-button-order.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const files = []
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (/\.(jsx|tsx)$/.test(e.name)) files.push(p)
  }
}
walk(join(root, 'web/app/imports'))
walk(join(root, 'enterprise'))

/**
 * The buttons of each DialogActions row in `source`, in order: 'main' (contained, or contained under a condition: two
 * mutually exclusive main buttons may stand side by side at the end) or 'other'; `line` where it starts.
 */
export function dialogRows(source) {
  const rows = []
  for (const m of source.matchAll(/<DialogActions\b[^>]*>([\s\S]*?)<\/DialogActions>/g)) {
    // a ternary's branches are rows of their own: split on the branch marks so `a ? (<A/>) : (<B/>)` is not one row
    for (const branch of m[1].split(/\)\s*:\s*\(|\?\s*\(/)) {
      const buttons = [...branch.matchAll(/<(?:Button|LoadingButton)\b([^>]*)>/g)].map((b) => (/variant=(?:"contained"|\{[^}]*'contained')/.test(b[1]) ? 'main' : 'other'))
      rows.push({ line: source.slice(0, m.index).split('\n').length, buttons })
    }
  }
  return rows
}

test('the order check sees a main action before another one', () => {
  assert.deepEqual(dialogRows('<DialogActions><Button variant="contained">Send</Button><Button>Cancel</Button></DialogActions>')[0].buttons, ['main', 'other'])
  assert.deepEqual(dialogRows('<DialogActions>{a ? (<><Button>Back</Button><Button variant="contained">Go</Button></>) : (<Button>Close</Button>)}</DialogActions>').map((r) => r.buttons), [[], ['other', 'main'], ['other']])
})

test('every dialog: right-aligned, the main action last', () => {
  const wrong = []
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    for (const row of dialogRows(source)) {
      const main = row.buttons.lastIndexOf('main')
      if (main >= 0 && main !== row.buttons.length - 1) wrong.push(`${relative(root, file)}:${row.line} ${row.buttons.join(' ')}`)
    }
    // a dialog's own button row without DialogActions (inside <Dialog>…</Dialog>): no main-then-Cancel pair
    // or anywhere in a dialog's own file (a Dialog, Panel, Sheet or Modal: its parts are often drawn by helpers)
    const scopes = /(Dialog|Panel|Sheet|Modal)\.jsx$/.test(file) && /<Dialog\b/.test(source) ? [{ 0: source, index: 0 }] : source.matchAll(/<Dialog\b[\s\S]*?<\/Dialog>/g)
    for (const d of scopes) {
      for (const m of d[0].matchAll(/<Button\b[^>]*variant="contained"[^>]*>[^\n]*\n\s*<Button\b(?![^>]*variant="contained")[^>]*>\s*Cancel\s*<\/Button>/g)) {
        wrong.push(`${relative(root, file)}:${source.slice(0, d.index + m.index).split('\n').length} main before Cancel`)
      }
    }
  }
  assert.deepEqual(wrong, [])
})
