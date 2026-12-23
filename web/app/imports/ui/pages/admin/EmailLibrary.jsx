import React, { useEffect, useMemo, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import MenuItem from '@mui/material/MenuItem'
import TableSortLabel from '@mui/material/TableSortLabel'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { demoText, isDemo, keyOf, libraryRows, meaning, priority, status } from './emailLibraryRows.mjs'

const row = { display:'flex', gap:1, flexWrap:'wrap', alignItems:'center' }
const panel = { minWidth:0, bgcolor:'background.paper', border:'1px solid', borderColor:'divider', borderRadius:3, p:2 }
const perPage = 15
const columns = { name:'Feature', demo:'Demo', status:'Status', priority:'Priority' }
const initial = {kind:'', query:'', use:'', column:'priority', desc:true}

export default function EmailLibrary() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [filters, setFilters] = useState(initial)
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState('')
  const [draft, setDraft] = useState(null)
  const [done, setDone] = useState('')
  const {kind,query,use,column,desc} = filters
  const items = useMemo(()=>data?.items || [],[data])
  const filtered = useMemo(()=>libraryRows(items,filters),[items,filters])
  const visible = filtered.slice(page*perPage, (page+1)*perPage)
  const item = visible.find(f=>keyOf(f)===selected) || visible[0]
  const demos = items.filter(isDemo)
  const targets = new Map(demos.map(f=>[f.id,f]))
  const categories = [...new Set(items.map(f=>f.kind))]
  function choose(id = '') { setSelected(id); setDraft(null); setDone('') }
  function change(patch) { setFilters({...filters,...patch}); setPage(0); choose() }
  function showDemo(id) {
    const next = {...initial,kind:'demos'}
    const index = libraryRows(items,next).findIndex(f=>f.id===id)
    if (index < 0) return
    setFilters(next)
    setPage(Math.floor(index/perPage))
    choose(keyOf(targets.get(id)))
  }
  async function load(rebuild = false, edit) {
    setBusy(true)
    setError('')
    setDone('')
    try {
      const result = edit ? await Meteor.callAsync('admin.mail.priority', edit) : await Meteor.callAsync('admin.mail.library',rebuild)
      setData(result)
      setDraft(null)
      if (edit) {
        const id = keyOf(item)
        const index = libraryRows(result.items,filters).findIndex(f=>keyOf(f)===id)
        setSelected(id)
        setPage(Math.max(0,Math.floor(index/perPage)))
        setDone('Priority saved. New comparisons start with this revision.')
      } else { setPage(0); choose() }
    } catch (e) { setError(e.reason || 'Could not load the library. Try refreshing it.') }
    finally { setBusy(false) }
  }
  useEffect(() => { load() }, [])
  const direction = desc ? 'desc' : 'asc'
  return <>
    <Box sx={{...row,mb:1}}>
      <Typography variant="body2" color="text.secondary" sx={{flex:'1 1 300px'}}>
        {data?.updatedAt ? 'Updated '+new Date(data.updatedAt).toLocaleString()+' · Ranking revision '+data.revision : 'Feature library'}
      </Typography>
      <Button variant="outlined" disabled={busy} onClick={()=>load(true)}>Refresh catalog</Button>
    </Box>
    {error && <Alert severity="error">{error}</Alert>}
    {data?.partial && <Alert severity="warning">Some integration data could not be refreshed. The catalog may be incomplete or out of date.</Alert>}
    {busy && <Typography role="status">Loading features…</Typography>}
    {data && <>
      <Box sx={{...row,mb:1}}>
        <Button variant={!kind&&!use?'contained':'outlined'} onClick={()=>change(initial)}>All entries ({items.length})</Button>
        <Button variant={kind==='demos'&&!use?'contained':'outlined'} onClick={()=>change({...initial,kind:'demos'})}>Unique demos ({demos.length})</Button>
        {['Ready','Preview','Held','Setup'].map(s=>{
          const count = demos.filter(f=>status(f)===s).length
          return count>0 && <Button key={s} variant={kind==='demos'&&use===s?'contained':'text'}
            onClick={()=>change({...initial,kind:'demos',use:s})}>
            {({Ready:'✓ Campaign ready',Preview:'Preview only',Held:'Awaiting release',Setup:'Setup needed'})[s]} ({count})
          </Button>
        })}
      </Box>
      <Typography variant="body2" sx={{mb:1.5}}>
        <strong>Priority runs from 1 to 100. Higher comes first.</strong> Activity can change the order. A dash means the entry has no campaign score.
      </Typography>
      <Box sx={{...row,mb:1.5}}>
        <TextField size="small" type="search" label="Search features and copy" value={query}
          onChange={e=>change({query:e.target.value})} sx={{flex:'1 1 230px'}} />
        <TextField select size="small" label="Collection" value={kind || 'all'} sx={{minWidth:183}}
          onChange={e=>change({kind:e.target.value==='all'?'':e.target.value,use:''})}>
          <MenuItem value="all">All collections</MenuItem>
          <MenuItem value="demos">Unique demos ({demos.length})</MenuItem>
          {categories.map(c=><MenuItem key={c} value={c}>{c} ({items.filter(r=>r.kind===c).length})</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Status" value={use || 'all'} sx={{minWidth:154}}
          onChange={e=>change({use:e.target.value==='all'?'':e.target.value})}>
          <MenuItem value="all">All statuses</MenuItem>
          {Object.keys(meaning).filter(s=>items.some(f=>(kind==='demos'?isDemo(f):!kind||kind===f.kind)&&status(f)===s))
            .map(s=><MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
        <Button onClick={()=>change(initial)}>Clear</Button>
      </Box>
      <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',md:'minmax(0,1.55fr) minmax(286px,1fr)'},gap:2,alignItems:'start'}}>
        <Box sx={{...panel,overflowX:'auto',px:{xs:1,sm:2}}}>
          <Box sx={{...row,justifyContent:'space-between'}}>
            <Typography variant="body2" aria-live="polite">{filtered.length ? (page*perPage+1)+'–'+(page*perPage+visible.length)+' of '+filtered.length : 'No matches'}</Typography>
            <Box><Button disabled={!page||busy} onClick={()=>{setPage(page-1);choose()}}>Previous</Button>
              <Button disabled={(page+1)*perPage>=filtered.length||busy} onClick={()=>{setPage(page+1);choose()}}>Next</Button></Box>
          </Box>
          <Box component="table" aria-label="Feature library" sx={{width:'100%',fontSize:14,borderCollapse:'collapse',
            '& td, & th':{textAlign:'left',py:1,px:.65,borderBottom:'1px solid',borderColor:'divider'},
            '& th':{whiteSpace:'nowrap'},'& td':{overflowWrap:'anywhere',lineHeight:1.35},
            '& .MuiTableSortLabel-icon':{mx:.25,fontSize:16},'& td:last-child':{textAlign:'right',fontVariantNumeric:'tabular-nums'}}}>
            <thead><tr>{Object.entries(columns).map(([id,label])=>
              <th key={id} scope="col" aria-sort={column===id?(desc?'descending':'ascending'):undefined}>
                <TableSortLabel active={column===id} direction={column===id?direction:id==='priority'?'desc':'asc'}
                  onClick={()=>change({column:id,desc:column===id?!desc:id==='priority'})}>{label}</TableSortLabel>
              </th>)}</tr></thead>
            <tbody>{visible.map(f=><Box component="tr" key={keyOf(f)} sx={{bgcolor:f===item?'action.selected':'transparent'}}>
              <td><Button onClick={()=>choose(keyOf(f))} aria-pressed={f===item} sx={{textTransform:'none',p:0,textAlign:'left',justifyContent:'start',minWidth:0,lineHeight:1.4}}>{f.name}</Button>
                <Typography display="block" variant="caption" color="text.secondary">{f.group}</Typography></td>
              <td>{!isDemo(f) && targets.has(f.related||f.demo) ?
                <Button onClick={()=>showDemo(f.related||f.demo)} sx={{textTransform:'none',fontWeight:400,p:0,minWidth:0,textAlign:'left',lineHeight:1.35}}>{f.demoName}</Button>
                : demoText(f) || '—'}</td>
              <td title={meaning[status(f)]}>{f.active ?
                <Box component="span" role="img" aria-label="Campaign ready" sx={{display:'inline-grid',placeItems:'center',width:21,height:21,borderRadius:'50%',bgcolor:'success.main',color:'success.contrastText',fontWeight:700}}>✓</Box>
                : status(f)}</td><td>{priority(f) ?? '—'}</td>
            </Box>)}</tbody>
          </Box>
        </Box>
        {item && <Box sx={{...panel,position:{md:'sticky'},top:76,overflowWrap:'anywhere',gridRow:{xs:1,md:'auto'},gridColumn:{md:2}}}>
          <Box sx={row}><Chip label={item.gate} size="small" /><Typography variant="caption">{item.kind}</Typography></Box>
          <Typography component="h2" variant="h6" sx={{my:1}}>{item.name}</Typography>
          {!isDemo(item) && <Typography variant="body2" color="text.secondary">{item.detail}</Typography>}
          {item.kind==='Agent actions' && <Typography component="code" variant="caption">{item.id}</Typography>}
          <Typography variant="body2" sx={{my:1}}>{meaning[status(item)]}</Typography>
          {item.headline && <>
            <Typography fontWeight={700} sx={{mt:1.5}}>{item.headline}</Typography>
            <Typography variant="body2" sx={{my:1}}>{item.copy}</Typography>
            {item.asset && <Box component="img" src={'/tips/'+item.asset} alt={item.alt} sx={{display:'block',width:'100%',borderRadius:2,mb:1}} />}
            {item.asset && <Box sx={row}>
              <Button component="a" href={'/tips/'+item.asset} target="_blank" rel="noopener noreferrer">Open GIF</Button>
              {!isDemo(item) && targets.has(item.related||item.demo) && <Button onClick={()=>showDemo(item.related||item.demo)}>View shared demo</Button>}
            </Box>}
            {item.topics && <Typography variant="body2" color="text.secondary">Appears with {item.topics.join(' · ')}</Typography>}
            {item.editable ? <>
              <Box sx={{...row,mt:2}}>
                <TextField size="small" label="Priority" type="number" value={draft ?? item.priority}
                  onChange={e=>setDraft(e.target.value)} sx={{width:100}} slotProps={{htmlInput:{min:1,max:100}}} />
                <Button variant="outlined" disabled={busy || !Number.isInteger(+draft) || +draft<1 || +draft>100 || +draft===item.priority}
                  onClick={()=>load(false,{id:item.demo,value:+draft,revision:data.revision})}>Save priority</Button>
              </Box>
              <Typography variant="caption">Applies to the shared {item.demoName} demo. Saving starts a new ranking revision.</Typography>
            </> : item.active && <Typography display="block" variant="caption" sx={{mt:1}}>An unopened agent handoff always comes first. This priority is fixed.</Typography>}
            {done && <Alert severity="success">{done}</Alert>}
          </>}
        </Box>}
      </Box>
    </>}
  </>
}
