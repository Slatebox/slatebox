// The slate style (the default preset): the fonts, note colors, background and presentation bar every slate gets.
// It edits the same preset value as before; every field shows what slates get when it is left unset.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Collapse from '@mui/material/Collapse'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Popover from '@mui/material/Popover'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import CONSTANTS from '../../../api/common/constants'
import {
  BAR_TEXT_PX, BRAND_FONTS, SIZE_CHOICES, MIN_FONT_SIZE, MAX_FONT_SIZE, SLATEBOX_DEFAULTS,
  backgroundKind, backgroundOf, backgroundValue, colorName, fontInfo, fontSize, inkOn, normalHex,
} from './brandKit.mjs'
import ColorInput from '../../common/ColorInput'
import { ContrastBadge, Dot, Label } from './ui'
import { plainColor, plainFont } from '../../../api/common/svg-values.mjs'

/**
 * A button showing a color; opens the kit's swatches, black and white, and any color. onChange(color, how): how is 'show'
 * while a color is being picked and 'back' when it is not kept after all; without it, the color is chosen.
 */
export function ColorChoice({ value = null, palette, onChange, label, allowAuto = false, disabled = false, testId }) {
  const [anchor, setAnchor] = useState(null)
  const plain = { '#ffffff': 'White', '#111111': 'Black', '#000000': 'Black' }
  const name = value ? (palette.find((c) => c.value === value)?.name || plain[value] || colorName(value)) : 'Automatic'
  const swatches = [...palette.map((c) => ({ value: c.value, name: c.name })), { value: '#ffffff', name: 'White' }, { value: '#111111', name: 'Black' }]
    .filter((s, i, all) => all.findIndex((o) => o.value === s.value) === i)
  const pick = (v) => { setAnchor(null); onChange(v) }
  return (
    <>
      <ButtonBase disabled={disabled} onClick={(e) => setAnchor(e.currentTarget)} aria-label={`${label}: ${name}`} data-color-choice={testId}
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1, py: 0.5, borderRadius: '8px', border: '1px solid', borderColor: 'divider', minHeight: 36, maxWidth: '100%' }}>
        <Dot color={value || 'transparent'} />
        <Typography variant="body2" noWrap sx={{ minWidth: 0 }}>{name}</Typography>
      </ButtonBase>
      <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        <Box sx={{ p: 1.5, display: 'grid', gap: 1, maxWidth: 280 }}>
          <Typography variant="caption" color="text.secondary">{label}</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
            {swatches.map((s) => (
              <ButtonBase key={s.value} onClick={() => pick(s.value)} aria-label={s.name} title={s.name}
                sx={{ width: 30, height: 30, borderRadius: '8px', bgcolor: plainColor(s.value), border: '2px solid', borderColor: s.value === value ? 'primary.main' : 'rgba(0,0,0,.15)' }} />
            ))}
          </Box>
          <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer' }}>
            <ColorInput value={value || '#40709a'} begin={() => ({ show: (color) => onChange(color, 'show'), back: () => onChange(value, 'back'), keep: (color) => onChange(color) })} aria-label="Any color" style={{ width: 30, height: 30, border: 0, padding: 0, background: 'none' }} />
            <Typography variant="body2">Any color</Typography>
          </Box>
          {allowAuto && <Button size="small" onClick={() => pick(null)}>Automatic (black or white)</Button>}
        </Box>
      </Popover>
    </>
  )
}

function FontField({ label, family, size, isSet, onFamily, onSize, sample, disabled, id, unsetHint, setHint = null }) {
  const info = fontInfo(family)
  const options = info.source === 'missing' ? [...BRAND_FONTS, info] : BRAND_FONTS
  const chip = SIZE_CHOICES.find((s) => s.size === size)
  return (
    <Box data-font-field={id} sx={{ display: 'grid', gap: 1 }}>
      <Label hint={isSet ? setHint : unsetHint}>{label}</Label>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField select size="small" value={info.family} disabled={disabled} onChange={(e) => onFamily(e.target.value)}
          SelectProps={{ inputProps: { 'aria-label': `${label} font` }, renderValue: (v) => <Box component="span" sx={{ fontFamily: `"${plainFont(v)}"` }}>{v}</Box> }} sx={{ minWidth: 200, flex: '1 1 200px' }}>
          {options.map((f) => (
            <MenuItem key={f.family} value={f.family} sx={{ fontFamily: `"${plainFont(f.family)}"`, display: 'flex', gap: 1 }}>
              <span>{f.label === f.family ? f.family : `${f.family}`}</span>
              <Typography component="span" variant="caption" color="text.secondary" sx={{ fontFamily: 'inherit' }}>
                {f.source === 'served' ? f.label : f.source === 'system' ? 'on every computer' : 'not available on slates'}
              </Typography>
            </MenuItem>
          ))}
        </TextField>
        <ToggleButtonGroup size="small" exclusive value={chip ? chip.size : null} disabled={disabled} aria-label={`${label} size`}
          onChange={(_e, v) => v && onSize(v)}>
          {SIZE_CHOICES.map((s) => <ToggleButton key={s.key} value={s.size} aria-label={`${s.name}, ${s.size} pixels`} sx={{ px: 1.25 }}>{s.key}</ToggleButton>)}
        </ToggleButtonGroup>
        <TextField size="small" type="number" value={size} disabled={disabled} onChange={(e) => { const n = fontSize(e.target.value); if (n) onSize(n) }}
          inputProps={{ min: MIN_FONT_SIZE, max: MAX_FONT_SIZE, 'aria-label': `${label} size in pixels` }} sx={{ width: 92 }}
          InputProps={{ endAdornment: <Typography variant="caption" color="text.secondary">px</Typography> }} />
      </Box>
      {info.source === 'missing' && (
        <Typography variant="caption" color="error" component="div" role="note">
          {info.family} is not one of the fonts slates can draw, so notes show in the reader&apos;s default font. Pick one of the fonts listed.
        </Typography>
      )}
      <Box sx={{ fontFamily: `"${plainFont(info.family)}"`, fontSize: Math.min(size, 44), lineHeight: 1.25, overflowWrap: 'normal', wordBreak: 'normal', color: 'text.primary', minWidth: 0, overflow: 'hidden' }} aria-hidden data-font-sample={id}>
        {sample}
      </Box>
    </Box>
  )
}

/** A small group heading inside the style card. */
function Group({ title, children, id }) {
  return (
    <Box data-style-group={id} sx={{ display: 'grid', gap: 2, pt: 2, borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { pt: 0, borderTop: 0 } }}>
      <Typography variant="overline" component="h3" sx={{ lineHeight: 1.2, fontWeight: 750, letterSpacing: '.06em', color: 'text.secondary' }}>{title}</Typography>
      {children}
    </Box>
  )
}

function PairList({ title, hint, pairs, isSet, font, size, palette, onChange, disabled, id }) {
  const set = (i, patch, how) => onChange(pairs.map((p, j) => (j === i ? { ...p, ...patch } : p)), how)
  return (
    <Box data-pair-list={id} sx={{ display: 'grid', gap: 1 }}>
      <Label hint={isSet ? hint : `${hint} Not set: slates use the one below.`}>{title}</Label>
      {pairs.map((p, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <Box key={i} data-pair={`${id}-${i}`} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Box sx={{ px: 1.5, py: 0.75, borderRadius: '8px', bgcolor: plainColor(p.backgroundColor), color: plainColor(p.foregroundColor), fontFamily: `"${plainFont(font)}"`, fontWeight: 600, border: '1px solid rgba(0,0,0,.08)', minWidth: 52, textAlign: 'center' }} aria-hidden>Aa</Box>
          <ColorChoice label="Fill" value={p.backgroundColor} palette={palette} disabled={disabled} testId={`${id}-${i}-fill`}
            onChange={(v, how) => {
              const fill = normalHex(v)
              // Text left automatic (black or white) stays automatic on the new fill.
              set(i, { backgroundColor: fill, foregroundColor: p.foregroundColor === inkOn(p.backgroundColor) ? inkOn(fill) : p.foregroundColor }, how)
            }} />
          <ColorChoice label="Text" value={p.foregroundColor} palette={palette} disabled={disabled} allowAuto testId={`${id}-${i}-text`}
            onChange={(v, how) => set(i, { foregroundColor: v ? normalHex(v) : inkOn(p.backgroundColor) }, how)} />
          <ContrastBadge ink={p.foregroundColor} fill={p.backgroundColor} size={size} />
          {isSet && !disabled && (
            <IconButton size="small" aria-label={`Remove ${title.toLowerCase()} ${i + 1}`} onClick={() => onChange(pairs.filter((_, j) => j !== i))}><CloseIcon fontSize="small" /></IconButton>
          )}
        </Box>
      ))}
      {!disabled && pairs.length < 6 && (
        <Box>
          <Button size="small" startIcon={<AddIcon />} onClick={() => {
            const used = new Set(pairs.map((p) => p.backgroundColor))
            const fill = palette.find((c) => !used.has(c.value))?.value || '#e8eef3'
            onChange([...(isSet ? pairs : pairs.slice(0, 1)), { backgroundColor: fill, foregroundColor: inkOn(fill) }])
          }}>Add a color pair</Button>
        </Box>
      )}
    </Box>
  )
}

export default function StyleSection({ preset, style, palette, onChange, disabled }) {
  const [shading, setShading] = useState(false)
  const [aiNotesOpen, setAiNotesOpen] = useState(false)
  const set = (patch, label, how) => onChange({ ...preset, ...patch }, label, how)
  const kind = backgroundKind(preset)
  const bgHex = backgroundOf(preset)
  const setBackground = async (nextKind, hex, how) => {
    const value = normalHex(hex) || bgHex || palette.find((c) => c.role === 'neutral')?.value || '#f4f6f2'
    if (nextKind === 'none') { const { background, ...rest } = preset; onChange(rest, 'Background'); return }
    if (nextKind === 'color') { set({ background: backgroundValue('color', value) }, 'Background', how); return }
    // (the shades come from the server, once the color is chosen: until then the color alone)
    if (how) { set({ background: backgroundValue('gradient', value, [value]) }, 'Background', how); return }
    setShading(true)
    try {
      const shades = await Meteor.callAsync(CONSTANTS.methods.colors.buildColorPalette, { type: 'shades', base: value })
      set({ background: backgroundValue('gradient', value, shades) }, 'Background')
    } catch {
      set({ background: backgroundValue('gradient', value, [value]) }, 'Background')
    } finally {
      setShading(false)
    }
  }
  const aiSummary = [style.custom.noteFont || style.custom.noteSize ? `${style.noteFont} ${style.noteSize}px` : null, style.custom.notes ? `${style.notes.length} color pair${style.notes.length === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ') || 'Not set: the AI chooses'
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Group id="new-notes" title="New notes">
        <FontField id="heading" label="Font and size" family={style.headingFont} size={style.headingSize} isSet={style.custom.headingFont || style.custom.headingSize}
          sample="Quarterly roadmap" disabled={disabled} unsetHint={`Not set: new notes use ${SLATEBOX_DEFAULTS.headingFont} at ${SLATEBOX_DEFAULTS.headingSize}px.`}
          setHint="Every new note, and headings on slates made with Ask Slatebox."
          onFamily={(f) => set({ categoryFont: f }, 'Heading font')} onSize={(n) => set({ categoryFontSize: n }, 'Heading size')} />
        <PairList id="headings" title="Colors" hint="New notes take the first pair. Ask Slatebox uses all of them for headings."
          pairs={style.headings} isSet={style.custom.headings} font={style.headingFont} size={style.headingSize} palette={palette} disabled={disabled}
          onChange={(next, how) => set({ categoryStyles: next }, 'Heading colors', how)} />
      </Group>
      <Group id="ai-notes" title="Notes under headings (Ask Slatebox only)">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1, minWidth: 180 }} data-ai-notes-summary="">{aiSummary}</Typography>
          <Button size="small" onClick={() => setAiNotesOpen((o) => !o)} aria-expanded={aiNotesOpen} aria-controls="brand-ai-notes" data-ai-notes-toggle=""
            endIcon={<ExpandMoreIcon sx={{ transform: aiNotesOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />}>
            {aiNotesOpen ? 'Hide' : disabled ? 'Show' : 'Edit'}
          </Button>
        </Box>
        <Collapse in={aiNotesOpen} id="brand-ai-notes" unmountOnExit>
          <Box sx={{ display: 'grid', gap: 2 }}>
            <FontField id="note" label="Font and size" family={style.noteFont} size={style.noteSize} isSet={style.custom.noteFont || style.custom.noteSize}
              sample="Interview twelve customers about onboarding" disabled={disabled} unsetHint="Not set: the AI picks fonts and sizes for the notes under headings."
              onFamily={(f) => set({ noteFont: f }, 'Note font')} onSize={(n) => set({ noteFontSize: n }, 'Note size')} />
            <PairList id="notes" title="Colors" hint="The AI uses these for the notes under headings."
              pairs={style.notes} isSet={style.custom.notes} font={style.noteFont} size={style.noteSize} palette={palette} disabled={disabled}
              onChange={(next, how) => set({ noteStyles: next }, 'Note colors', how)} />
          </Box>
        </Collapse>
      </Group>
      <Group id="slate" title="Slate and presentation">
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Label hint={kind === 'none' ? 'Not set: slates start white (dark in dark mode).' : 'Every new slate starts on it.'}>Slate background</Label>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
            <ToggleButtonGroup size="small" exclusive value={kind} disabled={disabled || shading} onChange={(_e, v) => v && setBackground(v)} aria-label="Slate background">
              <ToggleButton value="none">Slatebox&apos;s</ToggleButton>
              <ToggleButton value="color">One color</ToggleButton>
              <ToggleButton value="gradient">Soft gradient</ToggleButton>
            </ToggleButtonGroup>
            {kind !== 'none' && <ColorChoice label="Background color" value={bgHex} palette={palette} disabled={disabled || shading} onChange={(v, how) => setBackground(kind, v, how)} testId="background" />}
            {shading && <Typography variant="caption" color="text.secondary">Making the gradient…</Typography>}
          </Box>
        </Box>
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Label hint="The bar under a published presentation, with its buttons and words.">Presentation bar</Label>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
            <ColorChoice label="Bar color" value={style.barColor} palette={palette} disabled={disabled} testId="bar"
              onChange={(v, how) => set({ presentationMenuBgColorKey: normalHex(v), ...(style.custom.controls ? {} : { presentationControlsColorKey: inkOn(normalHex(v)) }) }, 'Presentation bar', how)} />
            <ColorChoice label="Buttons and words" value={style.controlsColor} palette={palette} disabled={disabled} allowAuto testId="controls"
              onChange={(v, how) => set({ presentationControlsColorKey: v ? normalHex(v) : inkOn(style.barColor) }, 'Presentation controls', how)} />
            <ContrastBadge ink={style.controlsColor} fill={style.barColor} size={BAR_TEXT_PX} />
          </Box>
        </Box>
      </Group>
    </Box>
  )
}
