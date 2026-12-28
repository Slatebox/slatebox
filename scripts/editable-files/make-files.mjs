// Writes the hard test slate's files (hard-slate.mjs) for a hand test in the real presentation and
// design tools. docs/export.md says what to look for.
//   node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs scripts/editable-files/make-files.mjs <folder>
// writes hard-slate.pptx (Export > PowerPoint > Editable notes). With --engine <a built slateboxjs folder that has
// esbuild and playwright> it also draws the slate in Chromium as the page does, and writes the SVG for design
// tools, the SVG for the web, two clear-background PNGs and an A2 PDF.
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { editablePptxOf } from '../../web/app/server/actions/slate-editable.mjs'
import { hardSlate } from './hard-slate.mjs'

const [folder, flag, engineFolder] = process.argv.slice(2)
if (!folder || (flag && (flag !== '--engine' || !engineFolder))) throw new Error('Say the folder to write to, then --engine <folder> to draw the browser\'s files too.')
const out = resolve(folder)
await mkdir(out, { recursive: true })
const save = async (name, bytes, notes = []) => {
  await writeFile(join(out, name), bytes)
  console.log(`${name}  ${bytes.length} bytes${notes.map((n) => `\n    ${n}`).join('')}`)
}

const { made } = await editablePptxOf(hardSlate())
await save('hard-slate.pptx', made.bytes, made.warnings)

if (engineFolder) {
  const require = createRequire(join(resolve(engineFolder), 'package.json'))
  const ui = fileURLToPath(new URL('../../web/app/imports/ui/', import.meta.url))
  const built = await require('esbuild').build({
    stdin: {
      resolveDir: ui,
      contents: `import * as engine from 'slateboxjs'
        import { designSvg } from './common/designSvg.mjs'
        import { slatePng, slateSvg } from './common/slatePicture.mjs'
        import { slatePdfBytes } from './components/slate/slatePdf.js'
        window.made = { engine, designSvg, slatePng, slateSvg, slatePdfBytes }`,
    },
    bundle: true, format: 'esm', write: false, logLevel: 'error', outfile: 'page.js', target: 'chrome120',
    alias: { slateboxjs: resolve(engineFolder) }, nodePaths: [join(resolve(engineFolder), 'node_modules')],
    loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"' },
  })
  const browser = await require('playwright').chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } })
    page.on('pageerror', (error) => console.log(`page: ${error.message}`))
    await page.route('**/*', (route) => (route.request().url().startsWith('http://slate.test/')
      ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><div id="canvas" style="width:1300px;height:900px"></div>' })
      : route.abort())) // no other host is asked for anything
    await page.goto('http://slate.test/')
    await page.addScriptTag({ type: 'module', content: built.outputFiles[0].text })
    await page.waitForFunction(() => window.made)
    const files = await page.evaluate(async (saved) => {
      const { engine, designSvg, slatePng, slateSvg, slatePdfBytes } = window.made
      const Slate = (engine.Slatebox ?? engine.default ?? engine).slate ?? engine.Slate
      const slate = await new Slate({ container: 'canvas', viewPort: { showGrid: false }, name: saved.options.name, showbirdsEye: false, showZoom: false, showUndoRedo: false, showLocks: false, showMultiSelect: false, showAddNodes: false, allowCollaboration: false, autoResizeNodesBasedOnText: false }, { onInitCollaboration: async () => null }).init()
      await slate.loadJSON(JSON.stringify(saved))
      await new Promise((done) => setTimeout(done, 1500))
      const on = slate.v2 ?? slate
      const text = async (blob) => new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result.split(',')[1]); r.readAsDataURL(blob) })
      const design = await designSvg(on)
      const some = await designSvg(on, { nodes: ['long', 'bold'] })
      return {
        design, some,
        web: await slateSvg(on),
        clear: await text(await slatePng(on, { scale: 2, asBinary: true, noBackground: true, alpha: true })),
        few: await text(await slatePng(on, { scale: 2, asBinary: true, noBackground: true, alpha: true, nodes: ['long', 'bold', 'photo'] })),
        pdf: await text(new Blob([(await slatePdfBytes(on, { paper: 'a2', title: saved.options.name })).bytes])),
      }
    }, hardSlate())
    await save('hard-slate-design.svg', Buffer.from(files.design.svg), files.design.notes)
    await save('hard-slate-design-two-notes.svg', Buffer.from(files.some.svg), files.some.notes)
    await save('hard-slate-web.svg', Buffer.from(files.web))
    await save('hard-slate-clear.png', Buffer.from(files.clear, 'base64'))
    await save('hard-slate-clear-three-notes.png', Buffer.from(files.few, 'base64'))
    await save('hard-slate-a2.pdf', Buffer.from(files.pdf, 'base64'))
  } finally {
    await browser.close()
  }
}
