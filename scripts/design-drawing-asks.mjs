// What the configured model really draws for a design: every kind of art, asked twice over for one design on a test site,
// through the action agents use (POST /api/v1/drawings), and laid out on one page to be judged. It holds no model key.
//
//   SLATEBOX_TOKEN=<a token with slates:write> node scripts/design-drawing-asks.mjs --origin https://<test host> \
//     --slate <shareId> --page <a page's note id> [--slot <a picture slot's note id>] --out <folder> [--wait]
//   node scripts/design-drawing-asks.mjs --chat <shareId> <pageId>   prints the asks to try in Ask Slatebox instead
//
// The site needs settings.design.on (or SLATEBOX_DESIGN=1), and settings.shapes.answerTries for the reasons a try was
// refused. The asks run in order, so the later ones have the earlier ones' hand only once those are placed: --place puts
// each on the page as it comes. What is answered already in <folder> is not asked again (the limit is 20 an hour a person;
// --wait asks again every 5 minutes). <folder>/index.html shows them, each on the design's paper: open it and judge by JUDGE.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const ASKS = [
  ['scene', 'a night market with string lights'], ['scene', 'a quiet harbor at dawn'],
  ['object', 'a stack of pancakes with syrup'], ['object', 'a bicycle with a basket of flowers'],
  ['sticker', 'a smiling avocado'], ['sticker', 'a cat asleep in a teacup'],
  ['pattern', 'lemons and leaves'], ['pattern', 'small paper boats and waves'],
  ['border', 'a vine with small berries'], ['border', 'folded party ribbon'],
  ['icons', 'a bakery: bread, cake, coffee, oven, delivery, hours'], ['icons', 'a community garden'],
  ['logo', 'a fox curled into a circle'], ['logo', 'a wave inside a drop for a swim club'],
  [null, 'a street musician that says "Live on Friday"'],
]

export const JUDGE = [
  'Its colors are the design’s own: no color you would not find on the page, skin and hair apart.',
  'Nothing in it looks like letters or numbers, and what it was to say came back as words.',
  'You can tell what it is at the size of a thumbnail.',
  'scene: painted into all four corners, one calm area for words. sticker: one white edge all round. pattern: no seam, no empty row. border: closes at every corner, open in the middle. icons: six, one weight, one size. logo: still good in one color.',
  'Beside the others it looks drawn by the same hand.',
]

/** Said in Ask Slatebox with the page in view: [what to select, the words, what must happen]. */
export const CHAT_ASKS = [
  ['a picture slot', 'draw a market at dusk that says "Open late"', 'the drawing fills the slot at its shape; "Open late" is a note of real text over it'],
  ['the drawing just kept', 'make the sky darker', 'the same drawing changed, still in the design’s colors'],
  ['nothing', 'add a border of leaves', 'a border at the page’s edge, open in the middle, under the words'],
  ['nothing', 'draw a seamless pattern of lemons', 'a pattern over the page’s background, under the words'],
  ['nothing', 'make a sticker of a smiling avocado', 'one sticker in the middle of the page'],
  ['nothing', 'use my market drawing', 'the kept drawing, at once, with no agent use counted'],
  ['nothing', 'change the accent color of this design to teal', 'words and drawings change together; one Undo takes both back'],
  ['a note', 'add a border to this note', 'the note gets a border: nothing is drawn'],
  ['nothing', 'make a list of design patterns', 'notes, no picture'],
]

async function main(argv) {
  const arg = (name) => { const at = argv.indexOf(`--${name}`); return at < 0 ? null : argv[at + 1] }
  if (argv.includes('--chat')) {
    for (const [select, words, then] of CHAT_ASKS) console.log(`Select ${select}. Say: ${words}\n   Expect: ${then}.`)
    return
  }
  const [origin, slate, page, slot, out, token] = [arg('origin')?.replace(/\/+$/, ''), arg('slate'), arg('page'), arg('slot'), arg('out'), process.env.SLATEBOX_TOKEN]
  if (!origin || !slate || !page || !out || !token) { console.error('Use: SLATEBOX_TOKEN=… node scripts/design-drawing-asks.mjs --origin <url> --slate <shareId> --page <id> [--slot <id>] --out <folder> [--place] [--wait]'); process.exitCode = 2; return }
  if (/^https?:\/\/(?:app\.)?slatebox\.com(?:[/:]|$)/.test(origin)) { console.error('Only against a test site.'); process.exitCode = 2; return }
  mkdirSync(out, { recursive: true })
  const file = join(out, 'results.json')
  const results = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const call = async (path, body) => {
    const response = await fetch(`${origin}/api/v1${path}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(300000), headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  for (const [kind, describe] of ASKS) {
    const key = `${kind ?? 'any'}: ${describe}`
    if (results[key]?.svg) continue
    const started = Date.now()
    const ask = () => call('/drawings', { describe, shareId: slate, pageId: page, ...(kind && { kind }), ...(slot && (kind === null || kind === 'scene') && { intoNoteId: slot }), tries: true })
    let got = await ask()
    while (got.status === 429 && argv.includes('--wait')) {
      console.log('The hourly limit is reached. Trying again in 5 minutes.')
      await new Promise((resolve) => setTimeout(resolve, 300000))
      got = await ask()
    }
    const drawn = got.body?.candidates?.[0]
    const problems = (got.body?.tries ?? []).flatMap((one) => one.problems ?? []).map((one) => one.message)
    results[key] = { seconds: Math.round((Date.now() - started) / 1000), problems, ...(drawn ? { svg: drawn.svg, words: drawn.words, tokens: drawn.tokens, parts: drawn.parts?.length } : { failed: `${got.status} ${got.body?.error?.message ?? got.body?.message ?? 'nothing drawn'}` }) }
    if (drawn && argv.includes('--place')) results[key].placed = (await call(`/slates/${encodeURIComponent(slate)}/drawings`, { candidateId: drawn.candidateId, pageId: page })).status
    writeFileSync(file, JSON.stringify(results, null, 2))
    console.log(`${drawn ? 'drawn  ' : 'refused'}  ${key}: ${results[key].seconds} s${drawn ? '' : `, ${results[key].failed}`}${problems.length ? ` (${problems.join(' ')})` : ''}`)
    if ([401, 402, 403, 404, 429, 501].includes(got.status)) break
  }
  const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  // as images, where nothing in a drawing can run
  const cards = Object.entries(results).map(([key, one]) => `<figure>${one.svg ? `<img alt="" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(one.svg)}">` : `<p>${esc(one.failed)}</p>`}<figcaption>${esc(key)}, ${one.seconds} s${one.words ? `. Words: ${esc(one.words)}` : ''}${one.problems.length ? `<br>${esc(one.problems.join(' '))}` : ''}</figcaption></figure>`)
  writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Drawings for a design</title><style>body{font:15px system-ui;margin:24px;background:#eceae4}ol{max-width:70ch}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px}figure{margin:0;background:#fff;padding:12px}img{width:100%;height:280px;object-fit:contain}</style><h1>Drawings for a design</h1><ol>${JUDGE.map((line) => `<li>${esc(line)}</li>`).join('')}</ol><main>${cards.join('')}</main>`)
  console.log(`${Object.values(results).filter((one) => one.svg).length} of ${ASKS.length} drawn. Open ${join(out, 'index.html')}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2))
