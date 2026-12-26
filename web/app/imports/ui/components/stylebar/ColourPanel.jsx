import React from 'react'
import hexToRGB from 'hex-rgb'
import rgbToHex from 'rgb-hex'
import {
  toHex, BORDER_WIDTHS, BORDER_STYLES, NOTE_SHADOWS, colourName,
} from '../../../api/common/note-style.mjs'
import { Choices } from './parts'
import { lazyInside as lazy } from '../../common/guarded'
import { plainColor } from '../../../api/common/svg-values.mjs'

// The picker loads when someone opens Custom color, not with the app.
const LivePicker = lazy(() => import('./LivePicker'))
LivePicker.what = 'Custom color'

function Swatch({ colour, name, checked, onPick }) {
  return (
    <button type="button" className="sb-swatch" role="radio" aria-checked={Boolean(checked)} aria-label={name}
      title={name} style={{ background: plainColor(colour, '#ffffff') }} onClick={() => onPick(colour)} />
  )
}

/**
 * The full colour picker, beside the panel: hex, opacity, Cancel and Use colour. The notes or the line take the colour while
 * it is picked (packages(hex, opacity): what an edit would send); onUse writes it, once.
 */
export function CustomColour({ colour, opacity = 1, slate, packages, onUse, onCancel }) {
  const start = React.useMemo(() => {
    try {
      const c = hexToRGB(toHex(colour) ?? '#ffffff')
      return { r: c.red, g: c.green, b: c.blue, a: opacity ?? 1 }
    } catch { return { r: 255, g: 255, b: 255, a: 1 } }
  }, [colour, opacity])
  const [first] = React.useState(start)
  const [value, setValue] = React.useState(start)
  const picker = React.useRef(null)
  const hex = `#${rgbToHex(value.r, value.g, value.b)}`
  const [typed, setTyped] = React.useState(hex)
  React.useEffect(() => { setTyped(hex) }, [hex])
  return (
    <div className="sb-custom">
      <div className="sb-label">Custom color</div>
      <React.Suspense fallback={<div className="react-colorful" aria-hidden="true" />}>
        <LivePicker value={value} start={first} onChange={setValue} slate={slate} packages={packages} onUse={onUse} hold={picker} />
      </React.Suspense>
      <label className="sb-field" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span className="sb-label" style={{ margin: 0 }}>Hex</span>
        <input type="text" aria-label="Hex color" value={typed} maxLength={7}
          onChange={(e) => {
            setTyped(e.target.value)
            const h = toHex(e.target.value)
            if (h && /^#[0-9a-f]{6}$/i.test(e.target.value.trim())) {
              const c = hexToRGB(h)
              setValue({ r: c.red, g: c.green, b: c.blue, a: value.a })
            }
          }} />
        <span aria-label="Opacity">{Math.round(value.a * 100)}%</span>
      </label>
      <div className="sb-actions">
        <button type="button" className="sb-quiet" onClick={() => { picker.current?.cancel(); onCancel() }}>Cancel</button>
        <button type="button" className="sb-primary" onClick={() => { if (picker.current) picker.current.use(); else onUse(hex, Math.round(value.a * 100) / 100); onCancel() }}>Use color</button>
      </div>
    </div>
  )
}

/**
 * The colour panel: Fill, Border and Text tabs; recent colours first, then the slate's; "+"
 * for the full picker. Text starts on Auto (dark or white, whichever reads best on the fill).
 * Border leads with its thickness, None first: with None no color or line is chosen, and choosing one draws the border.
 * The note's shadow (its effect) is chosen there too, where the tab is offered `onEffect`. `widths` are the thicknesses
 * offered (a line shape has no None: note-style borderWidthsFor).
 */
export function ColourPanel({ tab, onTab, style, recent, slateColours, onFill, onBorder, onText, onEffect = null, onCustom, show, widths = BORDER_WIDTHS }) {
  const tabs = [
    show.fill && { key: 'fill', name: 'Fill' },
    show.border && { key: 'border', name: 'Border' },
    show.text && { key: 'text', name: 'Text' },
  ].filter(Boolean)
  const current = tab === 'fill' ? style.fill : tab === 'border' ? style.border : style.textColour
  const pick = tab === 'fill' ? onFill : tab === 'border' ? (c) => onBorder({ colour: c, opacity: 1 }) : (c) => onText(c)
  const selected = (c) => !current.mixed && current.value !== null && toHex(current.value) === toHex(c)
  const noBorder = !style.borderWidth.mixed && style.borderWidth.value === 'none'
  const undrawn = (words) => noBorder && <small aria-hidden>{words}</small>
  return (
    <div>
      <div className="sb-tabs" role="tablist" aria-label="Color of">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" className="sb-tab" aria-selected={tab === t.key}
            data-autofocus={tab === t.key ? '' : undefined} onClick={() => onTab(t.key)}>{t.name}</button>
        ))}
      </div>
      {tab === 'text' && (
        <button type="button" className="sb-auto" role="radio" aria-checked={!current.mixed && current.value === 'auto'} onClick={() => onText('auto')}>
          <span className="sb-dot" style={{ background: 'linear-gradient(135deg,#1b1f1d 0 50%,#ffffff 50% 100%)', width: 22, height: 22 }} aria-hidden />
          <span><b>Auto</b><small>Dark or white, whichever reads best on the fill</small></span>
        </button>
      )}
      {tab === 'border' && (
        <>
          <div className="sb-label">Thickness</div>
          <Choices label="Border thickness" value={style.borderWidth.mixed ? null : style.borderWidth.value}
            options={widths.map((b) => ({ key: b.key, name: b.name, text: b.name }))}
            onPick={(key) => onBorder({ width: key })} />
          <div className="sb-label" style={{ marginTop: 10 }}>Line{undrawn('no border now: pick one to draw it')}</div>
          <Choices label={noBorder ? 'Border line. No border now: pick one to draw it' : 'Border line'} value={style.borderStyle.mixed ? null : style.borderStyle.value}
            options={BORDER_STYLES.map((b) => ({ key: b.key, name: b.name, text: b.name }))}
            onPick={(key) => onBorder({ style: key })} />
          {onEffect && (
            <>
              <div className="sb-label" style={{ marginTop: 10 }}>Note shadow</div>
              <Choices label="Note shadow" value={style.effect.mixed ? null : style.effect.value}
                options={NOTE_SHADOWS.map((s) => ({ key: s.key, name: s.name, text: s.name }))}
                onPick={(key) => onEffect('vect', key)} />
            </>
          )}
        </>
      )}
      {recent.length > 0 && (
        <>
          <div className="sb-label">Recent</div>
          <div className="sb-swatches" role="radiogroup" aria-label="Recent colors">
            {recent.map((c) => <Swatch key={c} colour={c} name={colourName(c)} checked={selected(c)} onPick={pick} />)}
          </div>
        </>
      )}
      <div className="sb-label" style={{ marginTop: 10 }}>{tab === 'border' ? 'Border color' : 'Slate colors'}{tab === 'border' && undrawn('no border now')}</div>
      <div className="sb-swatches" role="radiogroup" aria-label={tab !== 'border' ? 'Slate colors' : noBorder ? 'Border color. No border now: pick one to draw it' : 'Border color'}>
        {slateColours.map((s) => <Swatch key={s.colour} colour={s.colour} name={s.name} checked={selected(s.colour)} onPick={pick} />)}
        <button type="button" className="sb-swatch sb-plus" aria-label="Custom color…" title="Custom color…" onClick={onCustom}>+</button>
      </div>
    </div>
  )
}
