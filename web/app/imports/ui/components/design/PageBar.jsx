// The bar over a page of a design: its name, its size, another page, its look and its file. Everything here is also a sentence
// in Ask Slatebox, from the same work (api/common/design/act.mjs), and is one step to undo. A page is chosen by pressing it
// where nothing lies on it, or with every part of it. fallback: the note's own bar, for a selection that is no page.
import React from 'react'
import AddIcon from '@mui/icons-material/Add'
import AspectRatioIcon from '@mui/icons-material/AspectRatio'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import DownloadIcon from '@mui/icons-material/Download'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined'
import { BarButton, Choices, Pop, Sheet, useRoving } from '../stylebar/parts'
import { act, sizeRefused, sizesRefused } from '../../../api/common/design/act.mjs'
import { PALETTES, colorsOf } from '../../../api/common/design/palettes.mjs'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { boxOf, kindOf, readSelected, setOf, readPages, sizeWords, stampPage, thingsSaid } from '../../../api/common/design/pages.mjs'
import { sizesRenamed } from '../../../api/common/design/piece.mjs'
import { SIZES, SIZE_GROUPS, UNIT_NAMES, saidSize, sizeNamed, typedSize } from '../../../api/common/design/sizes.mjs'
import { PAGE_FORMATS, fileWords } from '../../../api/common/design/page-file.mjs'
import { plainError } from '../../../api/common/plain-error.mjs'
import { missingPicturesWords } from '../../common/slatePicture.mjs'
import { inSight, showPage } from '../../common/showPage.mjs'
import { selectPage } from '../../common/addPage.mjs'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { standing } from '../../../api/client/photoSteps.mjs'
import { notesNow, tryOn } from '../../../api/client/tryOn.mjs'
import ColorInput from '../../common/ColorInput'
import { SEND_LABEL, canSendFile, sendFiles } from '../../../api/client/send-link.mjs'
import { takeSizes } from './pageSizes.mjs'
import FontShelf from './fonts/FontShelf'
import { useUnfinishedLine } from './UnfinishedLine'
import PageFindings from './PageFindings'
import { SizesDiffer } from './SizesCard'
import useSay from './useSay.mjs'
import './page-bar.css'

const PHONE_KEYS = ['size', 'look', 'download']
const TITLES = { size: 'Page size', look: 'Look', download: 'Download', more: 'Page', name: 'Page name' }
const reason = (error) => plainError(error, 'That did not work. Try again.')

/** A size as a small outline of the page. */
const Outline = ({ w, h }) => { const k = 20 / Math.max(w, h); return <svg viewBox="0 0 24 24" aria-hidden className="sb-page-outline"><rect x={12 - (w * k) / 2} y={12 - (h * k) / 2} width={Math.max(3, w * k)} height={Math.max(3, h * k)} rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg> }

/** One page in two more shapes. */
const Copies = () => <svg viewBox="0 0 24 24" aria-hidden className="sb-page-outline"><path d="M4 5.500h7v13H4zM14 5.500h6v6h-6zM14 14.500h6v4h-6z" fill="none" stroke="currentColor" strokeWidth="1.500" strokeLinejoin="round" /></svg>

/** The other two shapes a page is most often wanted in, asked for as a sentence. */
const ALSO = ({ size }) => (size.unit !== 'px' ? 'a post and a story of this' : size.h > size.w * 1.5 ? 'a post and a poster of this' : 'a story and a poster of this')

/** Everything on a page that its other sizes depend on, as texts to compare (a drawing by itself: long, and mostly the same one). */
const allOf = (page) => [page.options, ...page.parts].flatMap(({ svgContent = null, image = null, ...rest }) => [JSON.stringify(rest), svgContent, image])
const alike = (a, b) => a.length === b.length && a.every((one, i) => one === b[i])
/**
 * The sizes this page is not made in: { all: the reason when it is none of them, by: { [size id]: a few words } }. Worked out in short steps
 * while nobody types or has a finger down, and shown when all of it is known; what was known before stays until then.
 */
function useRefused(page) {
  const [known, setKnown] = React.useState(() => { const { done, value } = sizesRefused(page, SIZES).next(); return done ? value : { all: null, by: {} } }) // (what holds for every size is known at once)
  const seen = React.useRef({ all: [], n: 0 }), hand = React.useRef({ down: false, until: 0 })
  const all = allOf(page)
  if (!alike(all, seen.current.all)) seen.current = { all, n: seen.current.n + 1 }
  React.useEffect(() => {
    const rest = (ms) => { hand.current.until = performance.now() + ms }
    const heard = { keydown: () => rest(400), pointerdown: () => { hand.current.down = true }, pointerup: () => { hand.current.down = false; rest(250) }, pointercancel: () => { hand.current.down = false; rest(250) } }
    for (const [name, fn] of Object.entries(heard)) window.addEventListener(name, fn, true)
    return () => { for (const [name, fn] of Object.entries(heard)) window.removeEventListener(name, fn, true) }
  }, [])
  React.useEffect(() => {
    const steps = sizesRefused(page, SIZES)
    let timer = null
    const go = () => {
      const from = performance.now(), { down, until } = hand.current
      if (down || from < until) { timer = setTimeout(go, 100); return }
      do { const { done, value } = steps.next(); if (done) { setKnown(value); return } } while (performance.now() - from < 8)
      timer = setTimeout(go)
    }
    timer = setTimeout(go, seen.current.n > 1 ? 150 : 0) // (a teammate at work on the page changes it many times)
    return () => clearTimeout(timer)
  }, [seen.current.n]) // eslint-disable-line react-hooks/exhaustive-deps
  return known
}
/** Whether a page is not made in one size, asked now. */
function refusedNow(page, size) {
  const steps = sizesRefused(page, [{ id: 'one', ...size }])
  for (;;) { const { done, value } = steps.next(); if (done) return Boolean(value.all || value.by.one) }
}

function SizePanel({ page, onSize, onSay }) {
  const { all: stuck, by: refused } = useRefused(page)
  const now = sizeNamed(page.size)
  const [own, setOwn] = React.useState({ w: String(page.size.w), h: String(page.size.h), unit: page.size.unit })
  const [problem, setProblem] = React.useState('')
  const key = `${page.size.w} ${page.size.h} ${page.size.unit}`
  React.useEffect(() => { setOwn({ w: String(page.size.w), h: String(page.size.h), unit: page.size.unit }); setProblem('') }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (field) => (event) => setOwn((was) => ({ ...was, [field]: event.target.value }))
  const submit = (event) => {
    event.preventDefault()
    const { size, problem: wrong } = typedSize(own)
    if (wrong) setProblem(wrong)
    else change(size)
  }
  // (a size that is not made says so here, where it was asked for; the page may have changed since the list was worked out, so a press asks again)
  const change = ({ unit, w, h }, input = { page: { unit, w, h } }, quiet = false) => {
    const no = refusedNow(page, { unit, w, h })
    setProblem(no && !quiet ? sizeRefused(page, { unit, w, h }) ?? '' : '')
    if (!no) onSize(input)
  }
  React.useEffect(() => { setProblem('') }, [stuck])
  const off = stuck ? { 'aria-disabled': true, 'aria-describedby': 'sb-page-stuck' } : {}
  return <div className="sb-page-panel" data-page-panel="size">
    <form className="sb-page-own sb-field" onSubmit={submit} aria-label="Your own size">
      <label>Width<input inputMode="decimal" value={own.w} onChange={set('w')} data-page-width="" /></label>
      <span aria-hidden>x</span>
      <label>Height<input inputMode="decimal" value={own.h} onChange={set('h')} data-page-height="" /></label>
      <label>In<select value={own.unit} onChange={set('unit')} data-page-unit="">{Object.entries(UNIT_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <button type="submit" {...off} className="sb-primary" data-page-set="">Set</button>
    </form>
    {problem && problem !== stuck && <p className="sb-error" role="alert">{problem}</p>}
    {stuck && <p className="sb-page-stuck" id="sb-page-stuck" role="status" data-page-stuck="">{stuck}</p>}
    {page.size.w !== page.size.h && <button type="button" {...off} className="sb-row sb-page-turn" onClick={() => change({ ...page.size, w: page.size.h, h: page.size.w }, { turn: page.size.w > page.size.h ? 'tall' : 'wide' })} data-page-turn=""><Outline w={page.size.h} h={page.size.w} /><span>{page.size.w > page.size.h ? 'Turn it upright' : 'Turn it on its side'}</span></button>}
    {onSay && <button type="button" className="sb-row" onClick={() => onSay(ALSO(page))} data-page-also=""><Copies /><span>Also as {ALSO(page).replace(' of this', '')}</span></button>}
    {SIZE_GROUPS.map((group) => <div key={group.id} role="radiogroup" aria-label={group.label}>
      <div className="sb-label">{group.label}</div>
      <div className="sb-page-sizes">{SIZES.filter((one) => one.group === group.id).map((one) => (
        <button key={one.id} type="button" role="radio" aria-checked={now?.id === one.id} {...(now?.id === one.id ? {} : off)} {...(refused[one.id] && { 'aria-disabled': true })} className="sb-row" data-page-size={one.id} onClick={() => change(one, undefined, Boolean(refused[one.id]))}>
          <Outline {...one} /><span>{one.name}{refused[one.id] && <small data-page-refused="">{refused[one.id]}</small>}</span><span className="sb-value">{saidSize(one)}</span>
        </button>
      ))}</div>
    </div>)}
  </div>
}

function LookPanel({ page, run, pickPaper, onOps, onSay }) {
  const [tab, setTab] = React.useState('colors')
  const colors = colorsOf(page)
  const words = page.parts.filter((o) => kindOf(o) === 'words' && !o.isLocked)
  const families = [...new Set(words.map((o) => o.fontFamily))]
  const on = PALETTES.find((one) => one.paper === colors.paper && one.ink === colors.ink)
  const font = (pair) => {
    const heads = pair.heading ? thingsSaid(page, 'the names').map((o) => o.id) : []
    const rest = words.map((o) => o.id).filter((id) => !heads.includes(id))
    onOps([...(heads.length ? [{ kind: 'update_nodes', target: { ids: heads }, changes: { fontFamily: pair.heading } }] : []), ...(rest.length ? [{ kind: 'update_nodes', target: { ids: rest }, changes: { fontFamily: pair.text ?? pair.name } }] : [])], 'Changed the fonts')
  }
  return <div className="sb-page-panel" data-page-panel="look">
    <Choices label="Look" value={tab} options={[{ key: 'colors', text: 'Colors', name: 'Colors' }, { key: 'fonts', text: 'Fonts', name: 'Fonts' }]} onPick={setTab} />
    {tab === 'colors' ? <>
      <div className="sb-page-palettes" role="radiogroup" aria-label="Colors">
        {PALETTES.map((one) => <button key={one.id} type="button" role="radio" aria-checked={on?.id === one.id} className="sb-page-palette" data-page-palette={one.id} onClick={() => run('colors', { palette: one.id })}>
          <span className="sb-page-chips" aria-hidden style={{ background: one.paper }}>{[one.ink, one.accent, one.accent2, one.soft].map((hex, i) => <i key={i} style={{ background: hex }} />)}</span>
          <span>{one.name}</span>
        </button>)}
        <label className="sb-page-palette sb-page-any"><span className="sb-page-chips" aria-hidden style={{ background: plainColor(colors.paper) }} /><span>Page color</span><ColorInput key={page.id} value={colors.paper} begin={pickPaper} data-page-color="" /></label>
      </div>
    {onSay && <div className="sb-page-say">
        <button type="button" className="sb-choice-row" onClick={() => onSay('another look')} data-page-look="">Another look</button>
        <button type="button" className="sb-choice-row" onClick={() => onSay('use our brand')} data-page-brand="">Our brand</button>
      </div>}
    </> : <FontShelf current={families.length === 1 ? families[0] : null} sizes={words.map((o) => Number(o.fontSize) || 0)} onFont={(name) => font({ name })} onPair={font} />}
  </div>
}

function DownloadPanel({ slate, page, mates, phone = false }) {
  const [format, setFormat] = React.useState(page.size.unit === 'px' || (phone && canSendFile()) ? 'png' : 'pdf')
  const [twice, setTwice] = React.useState(false)
  const [all, setAll] = React.useState(mates.length > 1)
  const [busy, setBusy] = React.useState('')
  const [done, setDone] = React.useState('')
  const [error, setError] = React.useState('')
  const pages = all ? mates : [page]
  // On a phone a picture is sent, not kept in a folder: the phone's own share sheet, with the file in it.
  const sends = phone && canSendFile(PAGE_FORMATS.find(({ id }) => id === format).type)
  const drawn = React.useRef(null) // files drawn for a press that no longer counted
  const unfinished = useUnfinishedLine(slate, { alone: mates.length < 2 })
  React.useEffect(() => { drawn.current = null; unfinished.forget() }, [format, twice, all])
  const go = async (send = false) => {
    setBusy('Drawing it'); setDone(''); setError('')
    try {
      let missing = 0, says = '', files = send ? drawn.current : null
      drawn.current = null
      if (!files) {
        const { downloadPages } = await import('./pageDownload.mjs'), held = []
        const out = await downloadPages(slate.v2 ?? slate, pages, { format, twice, slateName: slate.options?.name, onPage: (n, of) => of > 1 && setBusy(`Page ${n} of ${of}`),
          ...(send && { save: (bytes, name, type) => held.push(new File([bytes], name, { type })) }) })
        missing = out.missing; says = out.says; files = send ? held : out.files
      }
      const how = send ? await sendFiles(files) : null
      if (how === 'again') drawn.current = files
      if (how === 'failed') throw new Error('It could not be sent. Download it instead.')
      setDone([send ? { sent: 'Sent.', cancelled: '', again: 'It is ready. Press Send once more.' }[how] : files > 1 ? `Downloaded ${files} files.` : 'Downloaded.', missingPicturesWords(missing), says].filter(Boolean).join(' '))
    } catch (err) { setError(reason(err)) }
    setBusy('')
  }
  return <div className="sb-page-panel" data-page-panel="download">
    <Choices label="Kind of file" value={format} options={PAGE_FORMATS.map(({ id, label }) => ({ key: id, text: label, name: label }))} onPick={(next) => { setFormat(next); setDone('') }} />
    {mates.length > 1 && <Choices label="Pages" value={all ? 'all' : 'one'} options={[{ key: 'all', text: `All ${mates.length} pages`, name: `All ${mates.length} pages` }, { key: 'one', text: `Only ${page.name}`, name: `Only ${page.name}` }]} onPick={(next) => { setAll(next === 'all'); setDone('') }} />}
    {page.size.unit === 'px' && format !== 'pdf' && <Choices label="Sharpness" value={twice ? 'twice' : 'exact'} options={[{ key: 'exact', text: 'Exact size', name: 'Exact size' }, { key: 'twice', text: 'Twice as sharp', name: 'Twice as sharp' }]} onPick={(next) => { setTwice(next === 'twice'); setDone('') }} />}
    <p className="sb-page-words" data-page-file="">{pages.length > 1 ? `${pages.length} pages, each at its own size` : fileWords(page, format, twice)}</p>
    {pages.map((one) => <PageFindings key={one.id} slate={slate} pageId={one.id} quiet rest={false} name={pages.length > 1 ? one.name : null} />)}
    {mates.length > 1 && <SizesDiffer slate={slate} pageId={page.id} />}
    {sends && <button type="button" className="sb-primary sb-page-go" disabled={Boolean(busy)} onClick={() => (drawn.current ? go(true) : unfinished.ask(pages, () => go(true), 'Send'))} data-page-send="">{SEND_LABEL}</button>}
    <button type="button" className={sends ? 'sb-choice-row' : 'sb-primary sb-page-go'} disabled={Boolean(busy)} onClick={() => unfinished.ask(pages, () => go())} data-page-download="">{busy || `Download ${PAGE_FORMATS.find(({ id }) => id === format).label}`}</button>
    {unfinished.line}
    <p className="sb-page-words" role="status">{done}</p>
    {error && <p className="sb-error" role="alert">{error}</p>}
  </div>
}

function NamePanel({ page, onName }) {
  const [name, setName] = React.useState(page.name)
  return <form className="sb-page-panel sb-field sb-page-name" data-page-panel="name" onSubmit={(event) => { event.preventDefault(); if (name.trim()) onName(name.trim()) }}>
    <input aria-label="Page name" value={name} maxLength={80} data-autofocus="" onChange={(event) => setName(event.target.value)} data-page-name-field="" />
    <button type="submit" className="sb-primary" disabled={!name.trim()}>Save</button>
  </form>
}

export default function PageBar({ slate, nodes, mode, layer, barRef, noteRect, phoneSheet, setPhoneSheet, onAsk, canAsk, onReady, fallback = null }) {
  const v2 = slate?.v2 ?? slate
  const [open, setOpen] = React.useState(null)
  const say = useSay(slate)
  const [said, setSaid] = React.useState('')
  const [problem, setProblem] = React.useState('')
  const [, redraw] = React.useState(0)
  const anchors = React.useRef({})
  const stored = (v2?.getAllNodes?.() ?? []).map((node) => ({ options: standing(node) }))
  const pages = readPages(stored)
  const picked = readSelected(stored, nodes.map((node) => node.options?.id ?? node.id), pages)
  const page = picked?.kind === 'page' ? picked.page : null
  const phone = mode === 'phone'
  React.useLayoutEffect(() => { onReady?.() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useRoving(barRef, [mode, page?.id])
  React.useEffect(() => {
    setSaid(''); setProblem('')
    const sizes = page && takeSizes(page.id) // a page just added: its size is the next thing to choose
    if (sizes && phone) setTimeout(() => setPhoneSheet?.('size')) // after the bar has closed the last selection's sheet
    setOpen(sizes && !phone ? 'size' : null)
  }, [page?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!page) return fallback
  const mates = setOf(pages, page)

  async function onOps(operations, message = 'Changed the page', before) {
    if (!operations?.length) { before?.(); return }
    setProblem('')
    try {
      await executeSlateOperations({ slate, plan: { message, operations }, userMessage: message, before })
      redraw((n) => n + 1)
      onReady?.()
    } catch (error) { setProblem(reason(error)) }
  }
  const run = (id, input = {}) => {
    const out = act(id, input, { slate: { nodes: stored }, target: { page: page.id, ids: [page.id] }, pages })
    setSaid(out?.say ?? '')
    return onOps(out?.ops, out?.say)
  }
  // The page's color, shown on the page while it is picked, with the words that change so they can be read. Worked out from the
  // page as it was: a color passed on the way would leave the words in the ink it needed.
  const pickPaper = () => {
    const held = notesNow(slate), sheets = readPages(held), look = tryOn(slate)
    const make = (color) => act('background', { color }, { slate: { nodes: held }, target: { page: page.id, ids: [page.id] }, pages: sheets })
    const seen = (draw) => (...args) => { draw(...args); redraw((n) => n + 1) } // (the dot in the panel follows)
    return { show: seen((color) => look.plan(make(color)?.ops, held)), back: seen(look.back), leave: seen(look.leave), keep: (color) => {
      if (!look.open([page.id])) { look.leave(); return }
      const out = make(color)
      setSaid(out?.say ?? '')
      onOps(look.still(out?.ops ?? []), out?.say, look.back)
    } }
  }
  // a page added or copied lands beside the last one, mostly out of sight, where nothing seemed to have happened: it is shown, and chosen
  const another = async (id) => {
    await run(id)
    const made = (v2.getAllNodes?.() ?? []).find(({ options: o }) => o?.page && !stored.some(({ options }) => options.id === o.id))
    if (made) await selectPage(slate, made.options.id)
  }
  const close = (refocus) => { const was = open; setOpen(null); if (refocus && was) anchors.current[was]?.focus() }
  const toggle = (key) => (phone ? setPhoneSheet?.(phoneSheet === key ? null : key) : setOpen((was) => (was === key ? null : key)))
  const shut = () => { close(true); setPhoneSheet?.(null) }
  const onSay = canAsk ? (text) => { shut(); say(text) } : null
  const place = mates.findIndex(({ id }) => id === page.id)
  const rows = [
    ['name', 'Rename the page'], ['add', 'Add a page'], ['copy', 'Duplicate'],
    ...(place > 0 ? [['earlier', 'Move earlier']] : []), ...(place > -1 && place < mates.length - 1 ? [['later', 'Move later']] : []),
    ...(canAsk ? [['send', 'Send to another tool']] : []), ...(canAsk && phone ? [['ask', 'Ask Slatebox']] : []), ['delete', 'Delete the page and what is on it'],
  ]
  const onRow = (key) => {
    if (key === 'name') return phone ? setPhoneSheet?.('name') : setOpen('name')
    shut()
    if (key === 'ask') return onAsk(nodes)
    if (key === 'send') return say('send it to Canva')
    if (key === 'add' || key === 'copy') return another(`${key}Page`)
    return run({ earlier: 'pageOrder', later: 'pageOrder', delete: 'removePage' }[key], key === 'earlier' ? { to: place } : key === 'later' ? { to: place + 2 } : {})
  }
  const panel = {
    // a new size, seen whole: a page grown past the canvas's edge is brought back into it
    size: () => <SizePanel page={page} onSize={(input) => run('size', input).then(() => { const now = v2.getNode?.(page.id)?.options; if (now && !inSight(v2, boxOf(now))) showPage(v2, boxOf(now)) })} onSay={onSay} />,
    look: () => <LookPanel page={page} run={run} pickPaper={pickPaper} onOps={onOps} onSay={onSay} />,
    download: () => <DownloadPanel slate={slate} page={page} mates={mates} phone={phone} />,
    name: () => <NamePanel page={page} onName={(name) => { onOps([...stampPage(page), { kind: 'update_nodes', target: { ids: [page.id] }, changes: { page: { name } } }, ...sizesRenamed(pages, page, name)], 'Renamed the page'); shut() }} />,
    more: () => <div className="sb-menu" role="group" aria-label="More">{rows.map(([key, label]) => <button key={key} type="button" className={`sb-row${key === 'delete' ? ' sb-danger' : ''}`} data-page-row={key} onClick={() => onRow(key)}><span /><span>{label}</span></button>)}</div>,
  }
  const lines = <>
    <p className="sb-visually-hidden" role="status" data-page-said="">{said}</p>
    {problem && <p className="sb-error" role="alert">{problem}</p>}
  </>
  const icons = { size: <AspectRatioIcon aria-hidden />, look: <PaletteOutlinedIcon aria-hidden />, download: <DownloadIcon aria-hidden />, more: <MoreHorizIcon aria-hidden /> }
  if (phone) {
    return <>
      <div ref={barRef} className="sb-style-bar" data-mode="phone" role="toolbar" aria-label={`Page: ${page.name}, ${sizeWords(page.size)}`} data-page-bar={page.id}>
        {PHONE_KEYS.map((key) => <BarButton key={key} label={key === 'size' ? 'Size of the page' : TITLES[key]} tip={false} className="sb-phone-btn" expanded={phoneSheet === key} onClick={() => toggle(key)}>{icons[key]}{key === 'size' ? 'Size' : TITLES[key]}</BarButton>)}
        <BarButton label="Delete the page and what is on it" tip={false} className="sb-phone-btn sb-danger" onClick={() => run('removePage')}><DeleteOutlineIcon aria-hidden />Delete</BarButton>
        <BarButton label="More" tip={false} className="sb-phone-btn" expanded={phoneSheet === 'more'} onClick={() => toggle('more')}>{icons.more}More</BarButton>
      </div>
      {lines}
      {panel[phoneSheet] && <Sheet title={TITLES[phoneSheet]} onClose={() => setPhoneSheet?.(null)} id={`sb-sheet-${phoneSheet}`}>{panel[phoneSheet]()}{phoneSheet !== 'download' && said && <p className="sb-page-words" aria-hidden>{said}</p>}</Sheet>}
    </>
  }
  const wide = mode === 'full'
  const button = (key, label, content, more = {}) => <BarButton ref={(el) => { anchors.current[key] = el }} label={label} tip={!wide} caret={key !== 'name'} expanded={open === key} controls={`sb-pop-${key}`} onClick={() => toggle(key)} {...more}>{content}</BarButton>
  return <>
    <div ref={barRef} className="sb-style-bar" data-mode={mode} role="toolbar" aria-label={`Page: ${page.name}, ${sizeWords(page.size)}`} data-page-bar={page.id}>
      {wide && button('name', `${page.name}: page name`, <span className="sb-page-title">{page.name}</span>)}
      {button('size', `${sizeWords(page.size)}: page size`, <>{!wide && icons.size}<span className="sb-page-size-words">{sizeWords(page.size)}</span></>)}
      <span className="sb-sep" aria-hidden />
      <BarButton label="Add page" tip={!wide} onClick={() => another('addPage')} data-page-add=""><AddIcon aria-hidden />{wide && 'Add page'}</BarButton>
      {button('look', 'Look: colors and fonts', <>{icons.look}{wide && 'Look'}</>)}
      {button('download', 'Download the page', <>{icons.download}{wide && 'Download'}</>)}
      {button('more', 'More', icons.more, { tip: true, caret: false })}
      {canAsk && <><span className="sb-sep" aria-hidden /><BarButton className="sb-ask" tip={!wide} label="Ask Slatebox about this page" onClick={() => onAsk(nodes)}><AutoAwesomeIcon aria-hidden style={{ width: 16, height: 16 }} />Ask</BarButton></>}
    </div>
    {lines}
    {['name', 'size', 'look', 'download', 'more'].map((key) => <Pop key={key} follow id={`sb-pop-${key}`} open={open === key} onClose={close} anchor={anchors.current[key] ?? anchors.current.more} layer={layer} note={noteRect} label={TITLES[key]} takeFocus={key === 'name'} side={key === 'size' || key === 'look'}>{open === key ? panel[key]() : null}</Pop>)}
  </>
}
