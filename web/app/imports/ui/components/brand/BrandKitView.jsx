// The brand kit for whoever may only look at it (BrandKitEditor draws it for everyone but the team's admins): the kit as it
// is, each part beside a picture of where it shows, and nothing to press. A part the kit does not have is left out, or
// says what slates have in its place; no logo is spoken of where this person's kit has none.
import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { plainBackground, plainColor, plainFont } from '../../../api/common/svg-values.mjs'
import BrandPreviewSlate from '../BrandPreviewSlate'
import { PresentationFrame } from './BrandPreview'
import { LogoTiles } from './LogoField'
import { LOGO_TYPES, ROLES, namedColor } from './brandKit.mjs'
import { Dot, Section } from './ui'

const ONE = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2.5 }
const TWO = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2.5, alignItems: 'start' }

function Fact({ label, children }) {
  return (
    <Box sx={{ display: 'grid', gap: 0.75, minWidth: 0 }}>
      <Typography variant="body2" sx={{ fontWeight: 650 }}>{label}</Typography>
      {children}
    </Box>
  )
}

const Words = ({ children }) => <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{children}</Typography>

function Font({ family, size, sample }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Box aria-hidden sx={{ fontFamily: `"${plainFont(family)}"`, fontSize: Math.min(size, 32), lineHeight: 1.3 }}>{sample}</Box>
      <Words>{family}, {size}px</Words>
    </Box>
  )
}

function Pairs({ pairs, font, palette }) {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
      {pairs.map((p, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <Box key={i} sx={{ px: 1.5, py: 0.75, borderRadius: '8px', bgcolor: plainColor(p.backgroundColor), color: plainColor(p.foregroundColor), border: '1px solid rgba(0,0,0,.12)', fontFamily: `"${plainFont(font)}"`, fontSize: 14, fontWeight: 600 }}>
          {namedColor(p.foregroundColor, palette)} on {namedColor(p.backgroundColor, palette)}
        </Box>
      ))}
    </Box>
  )
}

const Color = ({ value, palette }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Dot color={plainColor(value)} /><Words>{namedColor(value, palette)}</Words></Box>
)

export default function BrandKitView({ palette, logos, style, phone = false }) {
  const { custom } = style
  const shown = LOGO_TYPES.filter((type) => logos[type.key]?.value?.url)
  const square = logos.squareLogo?.value?.url || null
  const ownSlates = ['background', 'headings', 'headingFont', 'headingSize', 'notes', 'noteFont', 'noteSize'].some((part) => custom[part])
  const ownNotes = custom.noteFont || custom.noteSize || custom.notes
  return (
    <Box data-brand-view="" sx={{ display: 'grid', gap: 2, minWidth: 0 }}>
      <Section id="colors" title="Colors">
        {palette.length ? (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))', gap: 2 }}>
            {palette.map((color) => {
              const role = ROLES.find((one) => one.key === color.role)
              return (
                <Box key={color._id} data-brand-color={color.value} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
                  <Box aria-hidden sx={{ width: 52, height: 52, flexShrink: 0, borderRadius: '10px', bgcolor: plainColor(color.value), border: '1px solid rgba(0,0,0,.15)' }} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 650, overflowWrap: 'anywhere' }}>{color.name}</Typography>
                    <Words>{color.value}{role ? ` · ${role.name}` : ''}</Words>
                  </Box>
                </Box>
              )
            })}
          </Box>
        ) : <Words>Your team has no colors of its own yet.</Words>}
      </Section>

      {shown.length > 0 && (
        <Section id="logos" title={shown.length === 1 ? 'Logo' : 'Logos'}>
          <Box sx={shown.length === 1 ? ONE : TWO}>
            {shown.map((type) => (
              <Fact key={type.key} label={type.name}>
                <LogoTiles type={type} url={logos[type.key].value.url} />
                <Words>{type.use}</Words>
              </Fact>
            ))}
          </Box>
        </Section>
      )}

      <Section id="style" title="New slates" intro={ownSlates ? null : 'Your team has no style of its own yet, so new slates start with Slatebox\'s.'}>
        <Box sx={TWO}>
          <Box sx={{ display: 'grid', gap: 2.5, minWidth: 0 }}>
            <Fact label="New notes">
              <Font family={style.headingFont} size={style.headingSize} sample="Quarterly roadmap" />
              <Pairs pairs={style.headings} font={style.headingFont} palette={palette} />
            </Fact>
            <Fact label="Notes under headings, from Ask Slatebox">
              {ownNotes ? (
                <>
                  {(custom.noteFont || custom.noteSize) && <Font family={style.noteFont} size={style.noteSize} sample="Interview twelve customers" />}
                  {custom.notes && <Pairs pairs={style.notes} font={style.noteFont} palette={palette} />}
                </>
              ) : <Words>Ask Slatebox chooses what fits.</Words>}
            </Fact>
            <Fact label="Background">
              {custom.background ? (
                <Box sx={{ display: 'grid', gap: 1 }}>
                  <Color value={style.background} palette={palette} />
                  {style.backgroundColors.length > 1 && <Box aria-hidden sx={{ height: 20, borderRadius: '6px', border: '1px solid rgba(0,0,0,.12)', background: plainBackground(`linear-gradient(90deg, ${style.backgroundColors.join(', ')})`) }} />}
                </Box>
              ) : <Words>White, or dark in dark mode.</Words>}
            </Fact>
          </Box>
          <BrandPreviewSlate previewId="brand-kit" style={style} columns={phone ? 1 : 2} />
        </Box>
      </Section>

      <Section id="presentations" title="Published presentations" intro={custom.bar || custom.controls ? null : 'Your team has no bar colors of its own yet, so these are Slatebox\'s.'}>
        <Box sx={TWO}>
          <Box sx={{ display: 'grid', gap: 2.5, minWidth: 0 }}>
            <Words>Every presentation your team publishes plays in this frame. The slides themselves are your slate.</Words>
            {square && <Fact label="In the corner"><Words>Your square logo</Words></Fact>}
            <Fact label="Presentation bar"><Color value={style.barColor} palette={palette} /></Fact>
            <Fact label="Its buttons and words"><Color value={style.controlsColor} palette={palette} /></Fact>
          </Box>
          <PresentationFrame style={style} logoUrl={square} mark={false} />
        </Box>
      </Section>
    </Box>
  )
}
