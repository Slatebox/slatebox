import React from 'react'
import TextFieldsIcon from '@mui/icons-material/TextFields'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import AutoAwesomeMotionIcon from '@mui/icons-material/AutoAwesomeMotion'
import LinkIcon from '@mui/icons-material/Link'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import FlipToFrontIcon from '@mui/icons-material/FlipToFront'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import ContentCutIcon from '@mui/icons-material/ContentCut'
import BrushOutlinedIcon from '@mui/icons-material/BrushOutlined'
import FormatPaintIcon from '@mui/icons-material/FormatPaint'
import PhotoCameraOutlinedIcon from '@mui/icons-material/PhotoCameraOutlined'
import CodeIcon from '@mui/icons-material/Code'
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import BorderStyleIcon from '@mui/icons-material/BorderStyle'
import FormatAlignCenterIcon from '@mui/icons-material/FormatAlignCenter'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined'
import InsertChartOutlinedIcon from '@mui/icons-material/InsertChartOutlined'
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined'
import { FONTS, effectName, offeredKeyFont } from '../../../api/common/note-style.mjs'

const ICONS = {
  border: BorderStyleIcon, alignment: FormatAlignCenterIcon, font: TextFieldsIcon, picture: ImageOutlinedIcon,
  effects: AutoAwesomeMotionIcon, link: LinkIcon, locked: LockOutlinedIcon, order: FlipToFrontIcon,
  duplicate: ContentCopyIcon, 'copy-style': BrushOutlinedIcon, 'paste-style': FormatPaintIcon,
  'copy-picture': PhotoCameraOutlinedIcon, 'selection-svg': CodeIcon, behaviour: SettingsOutlinedIcon, security: ShieldOutlinedIcon, infographic: InsertChartOutlinedIcon, solid: LayersOutlinedIcon, 'cut-out': ContentCutIcon,
}
// Rows that open a list of their own (the rest act at once).
const OPENS = new Set(['border', 'alignment', 'font', 'picture', 'effects', 'link', 'order', 'security', 'solid'])

/** The rows of More, each with its current value. */
export function MoreRows({ rows, open, onRow }) {
  return (
    <div className="sb-menu" role="group" aria-label="More">
      {rows.map((row, i) => {
        const Icon = ICONS[row.key]
        return (
          <React.Fragment key={row.key}>
            {row.divider && i > 0 && <div className="sb-row-sep" aria-hidden />}
            <button type="button" className="sb-row" data-autofocus={(open ? row.key === open : i === 0) ? '' : undefined}
              aria-label={row.value && !row.toggle ? `${row.label}: ${row.value}` : row.label}
              role={row.toggle ? 'switch' : undefined} aria-checked={row.toggle ? row.value === 'On' : undefined}
              aria-expanded={OPENS.has(row.key) ? open === row.key : undefined}
              onClick={() => onRow(row.key)}>
              {Icon ? <Icon aria-hidden /> : row.icon || <span />}
              <span>{row.label}</span>
              {row.toggle
                ? <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><span className="sb-value">{row.value}</span><span className="sb-switch" data-on={row.value === 'On'} aria-hidden /></span>
                : <span className="sb-value">{row.value ?? ''}</span>}
              {OPENS.has(row.key) ? <ChevronRightIcon aria-hidden /> : <span />}
            </button>
          </React.Fragment>
        )
      })}
    </div>
  )
}

export function Back({ onBack, title }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
      <button type="button" className="sb-quiet" aria-label="Back to More" onClick={onBack} style={{ padding: 6 }}><ArrowBackIcon fontSize="small" /></button>
      <span className="sb-label" style={{ margin: 0 }}>{title}</span>
    </div>
  )
}

/**
 * Font: four fonts in a 2x2 grid, each written in its own lettering, and Bold. A note in another offered font
 * (Arial, from the API or MCP) shows that font first, checked, so the panel says what the canvas draws.
 */
export function FontPanel({ style, onFont, onBold, shelf = null }) {
  const current = style.font.mixed ? null : style.font.value
  const offered = offeredKeyFont(current)
  const fonts = offered ? [{ key: current, name: offered, family: offered }, ...FONTS] : FONTS
  return (
    <div>
      {shelf ?? <div className="sb-fonts" role="radiogroup" aria-label="Font">
        {fonts.map((f) => (
          <button key={f.key} type="button" className="sb-font" role="radio" aria-checked={current === f.key}
            style={f.key === current && offered ? { gridColumn: '1 / -1' } : undefined}
            data-autofocus={current === f.key ? '' : undefined} onClick={() => onFont(f.key)}>
            <span style={{ fontFamily: `'${f.family}'` }} aria-hidden>Aa</span>
            <span>{f.name}</span>
          </button>
        ))}
      </div>}
      {current === 'other' && <p className="sb-value" style={{ margin: '8px 0 0' }}>This note uses another font until you pick one.</p>}
      <button type="button" className="sb-row" role="switch" aria-checked={Boolean(style.bold.value)} style={{ marginTop: 8, width: '100%' }}
        onClick={() => onBold(!style.bold.value)}>
        <span style={{ fontWeight: 800 }} aria-hidden>B</span><span>Bold</span>
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <span className="sb-value">{style.bold.mixed ? 'Mixed' : style.bold.value ? 'On' : 'Off'}</span>
          <span className="sb-switch" data-on={Boolean(style.bold.value)} aria-hidden />
        </span><span />
      </button>
    </div>
  )
}

/** Effects and animation, with readable names; "None" clears. */
export function EffectsPanel({ available, current, onEffect, onAnimation, animations }) {
  const list = (target) => ['', ...Object.keys(available).filter((id) => (available[id].types || []).includes(target === 'vect' ? 'vect' : 'text'))]
  const anims = (target) => ['', ...Object.keys(animations).filter((id) => (animations[id].types || []).includes(target))]
  const group = (title, items, value, pick, name = effectName) => (
    <>
      <div className="sb-label" style={{ marginTop: 8 }}>{title}</div>
      <div role="radiogroup" aria-label={title} className="sb-choices">
        {items.map((id) => (
          <button key={id || 'none'} type="button" className="sb-btn" role="radio" aria-checked={value !== null && (value || '') === id}
            style={{ border: '1px solid var(--sb-border)' }} onClick={() => pick(id)}>{name(id)}</button>
        ))}
      </div>
    </>
  )
  const animName = (id) => (id ? animations[id]?.display || effectName(id) : 'None')
  return (
    <div style={{ width: 320 }}>
      {group('Note effect', list('vect'), current.vect, (id) => onEffect('vect', id))}
      {group('Text effect', list('text'), current.text, (id) => onEffect('text', id))}
      {anims('vect').length > 1 && group('Animation', anims('vect'), current.animVect, (id) => onAnimation('vect', id), animName)}
      {anims('text').length > 1 && group('Text animation', anims('text'), current.animText, (id) => onAnimation('text', id), animName)}
    </div>
  )
}

/** Link: a web address, said wrong in place, and Remove. */
export function LinkPanel({ link, onSave, onRemove }) {
  const [url, setUrl] = React.useState(link?.data || '')
  const [problem, setProblem] = React.useState('')
  return (
    <form className="sb-field" style={{ display: 'grid', gap: 8, width: 280 }} onSubmit={(e) => {
      e.preventDefault()
      const res = onSave(url)
      if (res?.error) setProblem(res.error)
    }}>
      <label>
        <span className="sb-label">Web address</span>
        <input type="text" inputMode="url" autoComplete="url" value={url} placeholder="https://example.com" data-autofocus="" aria-invalid={Boolean(problem)}
          aria-describedby={problem ? 'sb-link-problem' : undefined} onChange={(e) => { setUrl(e.target.value); setProblem('') }} />
      </label>
      {problem && <span id="sb-link-problem" className="sb-error" role="alert">{problem}</span>}
      <div className="sb-actions">
        {link?.show && <button type="button" className="sb-quiet" onClick={onRemove}>Remove link</button>}
        <button type="submit" className="sb-primary">Save link</button>
      </div>
    </form>
  )
}

export function OrderPanel({ onOrder }) {
  return (
    <div className="sb-menu" role="group" aria-label="Order">
      <button type="button" className="sb-row" data-autofocus="" onClick={() => onOrder('front')}><FlipToFrontIcon aria-hidden /><span>Bring to front</span><span /><span /></button>
      <button type="button" className="sb-row" onClick={() => onOrder('back')}><FlipToFrontIcon aria-hidden style={{ transform: 'scaleX(-1)' }} /><span>Send to back</span><span /><span /></button>
    </div>
  )
}
