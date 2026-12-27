import React from 'react'
import { groupKeys, groupStops } from '../../stylebar/parts'
import { byFeeling, findFonts, fontNamed, fontPairs, goesWith, FEELINGS } from '../../../../api/common/design/fonts/find.mjs'
import { offerDesignFonts } from '../../../../api/common/design/fonts/offer.mjs'
import './shelf.css'

// The fonts by feeling, each name in its own letters. The letters are outlines from one small file (names.json, made by
// scripts/design-fonts/build.py), so looking through the shelf downloads no font: only the one picked is fetched, by
// the canvas. One pick is one change, and one undo.

// (a slate opened before the studio's fonts were offered here takes them from now on)
offerDesignFonts()

let asked = null
const loadNames = (base) => {
  asked ??= fetch(`${base}/names.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('names')))).catch((err) => { asked = null; throw err })
  return asked
}

/** A family's name in its own letters; in plain ones until the file is in, or for a font every computer has. */
function Name({ font, names, size = 30 }) {
  const drawn = names?.names?.[font.slug]
  if (!drawn) return <span className="fs-plain" style={{ height: size, fontFamily: font.set === 'system' ? `'${font.name}'` : undefined }}>{font.name}</span>
  const [top, height] = names.box
  return (
    <svg className="fs-name" viewBox={`0 ${top} ${drawn[0]} ${height}`} style={{ height: size, width: (size * drawn[0]) / height }} aria-hidden focusable="false">
      <path d={drawn[1]} fill="currentColor" />
    </svg>
  )
}

/**
 * current: the family the selected notes are in, or null when they differ. onFont(name) sets it. sizes: the selected
 * notes' font sizes; with two sizes or more a pair can be set in one press, onPair(pair) (the largest is the heading).
 */
export default function FontShelf({ current, onFont, onPair, sizes = [], base = '/fonts/lib' }) {
  const [names, setNames] = React.useState(null)
  const [view, setView] = React.useState('fonts')
  const [query, setQuery] = React.useState('')
  const [feeling, setFeeling] = React.useState(null)
  const ref = React.useRef(null)
  const list = React.useRef(null)
  const search = React.useRef(null)
  React.useEffect(() => {
    let live = true
    loadNames(base).then((n) => { if (live) setNames(n) }).catch(() => {})
    return () => { live = false }
  }, [base])
  React.useLayoutEffect(() => { groupStops(ref.current) })
  // Opened on the font in use, not at the top of the list.
  React.useEffect(() => {
    // (Twice more: a font's real height is known only once it is drawn, content-visibility in shelf.css.)
    let frame
    const show = (more) => {
      const at = list.current?.querySelector('[aria-checked="true"]')
      if (at) list.current.scrollTop += at.getBoundingClientRect().top - list.current.getBoundingClientRect().top - 60
      if (at && more) frame = requestAnimationFrame(() => show(more - 1))
    }
    show(2)
    // The keyboard starts in the search, except on a phone, where that would raise its keyboard over the fonts.
    if (!globalThis.matchMedia?.('(pointer: coarse)').matches) search.current?.focus({ preventScroll: true })
    return () => cancelAnimationFrame(frame)
  }, [])
  const chosen = current ? fontNamed(current) : null
  const found = React.useMemo(() => findFonts(query, { feeling }), [query, feeling])
  const groups = query.trim() ? [{ id: 'found', fonts: found }] : byFeeling(found)
  const pairs = React.useMemo(() => fontPairs(), [])
  const both = Boolean(onPair) && new Set(sizes.map(Number)).size > 1
  const partners = chosen ? goesWith(chosen.name) : []
  const show = (name) => { setFeeling(null); setQuery(name); setView('fonts') }

  return (
    <div className="fs" ref={ref} onKeyDown={(e) => { if (e.key !== 'Escape') groupKeys(e) }}>
      <div className="sb-tabs" role="tablist" aria-label="Fonts">
        {[['fonts', 'Fonts'], ['pairs', 'Pairs']].map(([key, label]) => (
          <button key={key} type="button" role="tab" className="sb-tab" id={`fs-tab-${key}`} aria-controls="fs-panel" aria-selected={view === key} onClick={() => setView(key)}>{label}</button>
        ))}
      </div>
      <div role="tabpanel" id="fs-panel" aria-labelledby={`fs-tab-${view}`}>
        {view === 'fonts' ? (
          <>
            <div className="sb-field">
              <input type="search" aria-label="Find a font" placeholder="Try wedding, tall poster, handwriting" value={query} onChange={(e) => setQuery(e.target.value)} ref={search} />
            </div>
            <div className="fs-feelings" role="group" aria-label="Feeling">
              {FEELINGS.map((f) => (
                <button key={f.id} type="button" className="sb-pack" aria-pressed={feeling === f.id} title={f.hint} onClick={() => setFeeling(feeling === f.id ? null : f.id)}>{f.name}</button>
              ))}
            </div>
            <p className="fs-count" role="status">{found.length ? `${found.length} ${found.length === 1 ? 'font' : 'fonts'}` : 'No font fits those words. Try a feeling, such as loud or elegant.'}</p>
            <div className="fs-list" ref={list} role="radiogroup" aria-label="Font">
              {groups.map((g) => (
                <React.Fragment key={g.id}>
                  {g.name && <div className="fs-group" role="presentation"><b>{g.name}</b><span>{g.hint}</span></div>}
                  {g.fonts.map((f) => (
                    <button key={f.name} type="button" role="radio" className="fs-font" aria-checked={chosen === f} aria-label={`${f.name}: ${f.use}`} onClick={() => onFont(f.name)}>
                      <Name font={f} names={names} />
                      <span className="fs-use">{f.use}</span>
                    </button>
                  ))}
                </React.Fragment>
              ))}
            </div>
            {partners.length > 0 && (
              <div className="fs-with">
                <span>{chosen.name} goes with</span>
                {partners.map((p) => (
                  <button key={p.name + p.as} type="button" className="sb-pack" title={p.why} aria-label={`${p.name}, for the ${p.as}. ${p.why}`} onClick={() => show(p.name)}>{p.name}</button>
                ))}
              </div>
            )}
          </>
        ) : (
          <ul className="fs-pairs" aria-label="Fonts that go together">
            {pairs.map((p) => (
              <li key={`${p.heading}/${p.text}`} className="fs-pair">
                {[['heading', 34], ['text', 22]].map(([as, size]) => (
                  <button key={as} type="button" className="fs-half" aria-label={`${p[as]}: use it for the ${as}`} onClick={() => onFont(p[as])}>
                    <Name font={fontNamed(p[as])} names={names} size={size} />
                  </button>
                ))}
                <p>{p.why} <span>Good for {p.good}.</span></p>
                {both && <button type="button" className="sb-primary" onClick={() => onPair(p)}>Use both</button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
