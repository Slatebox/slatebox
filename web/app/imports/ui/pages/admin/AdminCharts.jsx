// Small views of the table/report already in memory. No chart SDK or remote requests.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { count } from './overview-format.mjs'
import { partsOf, periodScale, pointAt, rankBars } from './admin-charts.mjs'

const numerals = { fontVariantNumeric:'tabular-nums' }
const ink = theme => ({ bgcolor:'#397660', ...theme.applyStyles('dark',{bgcolor:'#8dc7ab'}) })
const fill = (i, marker = false) => theme => ({
  ...(marker ? { width:9, height:9, borderRadius:'2px', flexShrink:0 } : {}),
  bgcolor:['#306751','#dc9342','#537ba2','#93678c','#69a698','#9d6148','#818843'][i % 7],
  ...theme.applyStyles('dark', { bgcolor:['#92cfad','#f2bd74','#9ebfe5','#d8a6cd','#69bcb1','#e9aa90','#cdd680'][i % 7] }),
})
export function ChartPanel({ children, sx = {} }) {
  return <Box sx={{ minWidth:0, mb:2, px:{xs:1.75,sm:2.5}, py:2, border:1, borderColor:'divider',
    borderRadius:'14px', bgcolor:'background.paper', ...sx }}>{children}</Box>
}

export function ChartHeading({ title, note, children }) {
  return <Box sx={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:1, mb:1.25 }}>
    <Box sx={{ minWidth:0 }}>
      <Typography component="h3" variant="subtitle1" sx={{ lineHeight:1.3, fontWeight:700 }}>{title}</Typography>
      {note && <Typography component="div" variant="body2" color="text.secondary" sx={{ mt:0.25 }}>{note}</Typography>}
    </Box>
    {children}
  </Box>
}

export function MetricSwitch({ label, options, value, onChange }) {
  return <Box role="group" aria-label={label} sx={{ display:'flex', flexWrap:'wrap', gap:0.25, bgcolor:'action.hover', p:0.4, borderRadius:'12px' }}>
    {options.map(([id, title]) => <Button key={id} type="button" size="small" color="inherit"
      aria-pressed={id === value} onClick={() => onChange(id)}
      sx={{ minWidth:0, px:1.35, py:0.5, fontSize:13, fontWeight:650, lineHeight:1.7, borderRadius:'9px',
        ...(id === value && { bgcolor:'background.paper', boxShadow:'0 1px 3px #142c2126', '&:hover':{bgcolor:'background.paper'} }),
        '&:focus-visible':{outline:'2px solid currentColor'} }}>{title}</Button>)}
  </Box>
}

export function Track({ percent, height = 7 }) {
  if (!Number.isFinite(percent)) return null
  return <Box component="span" aria-hidden sx={{ display:'block', overflow:'hidden', borderRadius:'4px', bgcolor:'action.hover', height }}>
    <Box component="span" sx={theme=>({ ...ink(theme), display:'block', height:'100%', borderRadius:'inherit' })} style={{ width: `${Math.max(0,Math.min(100,percent))}%` }} />
  </Box>
}

export function Ranking({ title, note, rows, metrics = [['value', 'Count']], limit = 6, empty = 'No activity for this period.' }) {
  const [chosen, select] = React.useState(null)
  const [metric, label, format = count] = metrics.find(([key])=>key === chosen) || metrics[0]
  const ranked = rankBars(rows,metric,limit)
  return <Box component="section" data-admin-chart="ranking" aria-label={title} sx={{ minWidth:0 }}>
    <ChartHeading title={title} note={note}>
      {metrics.length > 1 && <MetricSwitch label={title} options={metrics} value={metric} onChange={select} />}
    </ChartHeading>
    {!ranked.length && <Typography variant="body2" color="text.secondary">{empty}</Typography>}
    <Box component="ol" aria-label={label} sx={{ m:0,p:0,listStyle:'none', display:'grid', gap:0.85 }}>
      {ranked.map(({ id, label: name, value, percent }, i) =>
        <Box component="li" key={id ?? i} sx={{display:'grid', gridTemplateColumns:'minmax(0, 36%) minmax(30px, 1fr) auto', gap:1.5, alignItems:'center' }}>
          <Typography variant="body2" title={name} sx={{overflowWrap:'anywhere',lineHeight:1.3}}>{name}</Typography>
          <Track percent={percent} height={9} />
          <Typography variant="body2" sx={{ ...numerals, fontWeight:650, minWidth:'3ch', textAlign:'right' }}>{format(value)}</Typography>
        </Box>)}
    </Box>
  </Box>
}

// A strip is only for mutually exclusive categories. Each labelled count is also printed in text.
export function Breakdown({ title, note, rows, empty = 'No activity to show.' }) {
  const parts = partsOf(rows)
  return <Box component="section" aria-label={title} data-admin-chart="breakdown" sx={{ minWidth:0 }}>
    <ChartHeading title={title} note={note} />
    {!parts.length ? <Typography variant="body2" color="text.secondary">{empty}</Typography> : <>
      <Box aria-hidden sx={{ display:'flex', height:12, borderRadius:'4px', overflow:'hidden', gap:'2px', mb:1.25 }}>
        {parts.map(({label,percent},i)=><Box key={label} sx={fill(i)} style={{flex:percent}} />)}
      </Box>
      <Box component="ul" sx={{ display:'flex', flexWrap:'wrap', columnGap:2.5, rowGap:0.75, p:0, m:0, listStyle:'none' }}>
        {parts.map(({label,value},i)=><Box component="li" key={label} sx={{display:'inline-flex',gap:0.85,alignItems:'center'}}>
          <Box aria-hidden sx={fill(i,true)} />
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap:'anywhere' }}>{label}</Typography>
          <Typography variant="body2" sx={{ ...numerals, fontWeight:700 }}>{count(value)}</Typography>
        </Box>)}
      </Box>
    </>}
  </Box>
}

export function Timeline({ title, note, points, unit, controls, height = 145, onInspect = null }) {
  const [position, set] = React.useState(null)
  const [focused, focus] = React.useState(false)
  const index = Math.min(position ?? points.length-1, points.length-1)
  const selected = points[index]
  if (!selected) return <Typography variant="body2" color="text.secondary">No activity for this period.</Typography>
  const { ceiling, bars, aparts, labels } = periodScale(points)
  const exact = bars[index] === null ? 'No data' : count(selected.total ?? selected.value)
  const noun = (selected.total ?? selected.value) === 1 ? unit.replace(/s$/, '') : unit
  const text = `${selected.detail || selected.label} · ${exact} ${noun}${selected.also ? `, ${selected.also}` : ''}`
  const pointIndex = event => {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    if (!width) return index
    return Math.min(points.length - 1, Math.max(0, Math.floor((event.clientX - left) / width * points.length)))
  }
  const pick = event => set(pointIndex(event))
  const keydown = event => {
    if (onInspect && event.key === 'Enter') {
      event.preventDefault()
      onInspect(selected)
      return
    }
    const next = pointAt(event.key, index, points.length)
    if (next !== null) { event.preventDefault(); set(next) }
  }
  return <Box component="section" aria-label={title} data-admin-chart="timeline" sx={{ minWidth:0 }}>
    <ChartHeading title={title} note={note}>{controls}</ChartHeading>
    <Box sx={{ display:'flex', gap:1, alignItems:'baseline', mb:1.5, flexWrap:'wrap' }}>
      <Typography component="span" sx={{...numerals, fontWeight:750, letterSpacing:'-.03em', fontSize:24, lineHeight:1.15}}>{exact}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ flex: '1 1 160px', minWidth: 0 }}>
        {noun} · {selected.detail || selected.label}{selected.also && ` · ${selected.also}`}
      </Typography>
      {onInspect && <Button size="small" variant="outlined" onClick={() => onInspect(selected)}
        aria-label={`View users for ${selected.detail}`}>View users</Button>}
    </Box>
    <Box sx={{ display:'grid', gridTemplateColumns:'auto minmax(0, 1fr)', gap:1.5 }}>
      <Box aria-hidden sx={{ display:'flex', flexDirection:'column', justifyContent:'space-between', height:height+16, mt:'-8px', textAlign:'right', color:'text.secondary', ...numerals, fontSize:12 }}>
        {[ceiling,ceiling/2,0].map(n=><span key={n}>{count(n)}</span>)}
      </Box>
      <Box sx={{ minWidth:0 }}>
        <Box role="slider" tabIndex={0} aria-label={title} aria-valuemin={1} aria-valuemax={points.length}
          aria-valuenow={index+1} aria-valuetext={text} aria-orientation="horizontal"
          onKeyDown={keydown} aria-keyshortcuts={onInspect ? 'Enter' : undefined}
          onClick={onInspect ? e => onInspect(e.detail ? points[pointIndex(e)] : selected) : undefined}
          onPointerDown={pick} onPointerMove={e=>{if(e.pointerType === 'mouse') pick(e)}}
          onPointerLeave={e=>{if(!onInspect && !focused && e.pointerType==='mouse') set(null)}}
          onFocus={()=>focus(true)} onBlur={()=>{focus(false);if (!onInspect) set(null)}}
          sx={{ position:'relative', height, display:'flex', cursor:onInspect ? 'pointer' : 'crosshair', touchAction:'pan-y',
            '&:focus-visible':{outline:'2px solid currentColor',outlineOffset:3} }}>
          {[0,50,100].map(n=><Box aria-hidden key={n} sx={{position:'absolute', top:`${n}%`, left:0, right:0, borderTop:1, borderColor:'divider'}} />)}
          {bars.map((percent,i)=><Box key={points[i].detail || points[i].label} aria-hidden sx={{ flex:1, display:'flex', flexDirection:'column', justifyContent:'end', alignItems:'center', position:'relative', minWidth:0,
            ...(index===i && {bgcolor:'action.hover',borderRadius:'5px 5px 0 0'}) }}>
            {aparts[i] > 0 && <Box data-admin-apart="" style={{ height:`${aparts[i]}%` }} sx={theme=>({
              width:'72%', maxWidth:54, borderRadius:'4px 4px 0 0', bgcolor:'#c3cfc3', ...theme.applyStyles('dark',{ bgcolor:'#50665b' }) })} />}
            {percent !== null && <Box style={{ height:`${percent}%` }} sx={theme=>({
              width:'72%', maxWidth:54, borderRadius:aparts[i] > 0 ? 0 : '4px 4px 0 0', bgcolor:index === i ? '#214e3e' : '#62a08a',
              ...theme.applyStyles('dark',{ bgcolor:index===i ? '#f7cb85' : '#73b49b' }),
              ...(index===i && percent>0 && {boxShadow:'inset 0 -3px #c67b27'}),
            })} />}
          </Box>)}
        </Box>
        <Box aria-hidden sx={{display:'flex',justifyContent:'space-between',mt:0.8,color:'text.secondary',fontSize:12,...numerals}}>
          {points.map((p,i)=>labels.has(i)?<span key={p.detail || p.label}>{p.label}</span>:null)}
        </Box>
      </Box>
    </Box>
  </Box>
}
