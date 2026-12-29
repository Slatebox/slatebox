// A design copied from the library on a page that has not fetched the engine's design part, as a browser opens it: run with
// `node --conditions=browser` (design-part-first.test.mjs), where slateboxjs/operations comes without that part. Each sentence is said
// to a fresh copy.
// Prints JSON: { before: whether the part was here already, out: what was answered, words, pictures }. `lost`: it cannot be
// fetched. `twice`: said once more, `again` is the answer.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { offerDesignFonts } from '../../web/app/imports/api/common/design/fonts/offer.mjs'
import { DESIGN_STARTERS } from '../../web/app/imports/api/common/library-designs/index.mjs'
import { librarySlateContent } from '../../web/app/server/library/slate-pack.mjs'
import { readPages } from '../../web/app/imports/api/common/design/pages.mjs'
import { DESIGN_FONTS_HERE } from './design-page.mjs'
import { world } from './design-world.mjs'

// (a page offers them as a slate opens: api/client/createSlate.js)
offerDesignFonts()
const sentence = process.argv[2], how = process.argv[3]
const { slate } = librarySlateContent(DESIGN_STARTERS.find(({ slug }) => slug === 'design-fall-fair'), applyPlanToJSON)
const logo = { name: 'fern.svg', url: 'https://files.example/u_ana_1.png', width: 600, height: 240 }
const page = readPages(slate.nodes)[0].id
/** Whether the part is here: a plan that needs it is refused without. */
const here = () => { try { applyPlanToJSON({ options: { id: 's' }, nodes: [] }, { message: 'x', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', x: 0, y: 0, width: 50, height: 50, style: { design: { page } } }] }); return true } catch (error) { if (/design part/.test(error.message)) return false; throw error } }
const before = here()
const prepare = async (plan) => { if (how === 'lost') throw new TypeError('Failed to fetch dynamically imported module: /design.mjs'); await (await import('slateboxjs')).designReady(plan) }
const w = world({ nodes: slate.nodes, host: { pageInView: () => page, logo: async () => logo, prepare } }), apply = w.host.apply
// (the app fetches what a plan needs before it is on the canvas: useDesignTalk.jsx apply)
w.host.apply = async (plans, ...rest) => { for (const operations of plans) await prepare({ operations }); return apply(plans, ...rest) }
const out = await w.ask(sentence).then((got) => got, (error) => ({ error: { name: error.name, message: error.message } }))
const again = how === 'twice' ? (await w.ask(sentence)).reply : null
const parts = readPages(w.nodes()).flatMap((one) => one.parts)
console.log(JSON.stringify({ before, out, again, words: parts.map((o) => String(o.text ?? '')).filter(Boolean), pictures: parts.filter((o) => o.image).length }))
