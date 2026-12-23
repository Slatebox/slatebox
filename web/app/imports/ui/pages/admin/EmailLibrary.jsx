import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'

const row = { display:'flex', gap:1, flexWrap:'wrap', alignItems:'center' }
const panel = { minWidth:0, bgcolor:'background.paper', border:'1px solid', borderColor:'divider', borderRadius:3, p:2 }
const perPage = 15
const keyOf = f => f.kind + '/' + f.id
const status = f => !f.demo ? 'Needs creative' : !f.asset ? 'On hold' : f.active ? 'Copy + GIF' : 'Unavailable'

export default function EmailLibrary() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState('')
  const [query, setQuery] = useState('')
  const [creative, setCreative] = useState('')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState('')
  const [draft, setDraft] = useState(null)
  const [done, setDone] = useState('')
  function choose(id = '') { setSelected(id); setDraft(null); setDone('') }
  function reset() { setPage(0); choose() }
  async function load(rebuild = false, change) {
    setBusy(true)
    setError('')
    setDone('')
    try {
      const result = change ? await Meteor.callAsync('admin.mail.priority', change) : await Meteor.callAsync('admin.mail.library',rebuild)
      setData(result)
      setDraft(null)
      if (change) setDone('Priority saved. New comparisons start with this revision.')
      else reset()
    } catch (e) { setError(e.reason || 'Could not load the library. Try refreshing it.') }
    finally { setBusy(false) }
  }
  useEffect(() => { load() }, [])
  const items = data?.items || []
  const categories = [...new Set(items.map(r=>r.kind))]
  const terms = query.toLowerCase().trim().split(/\s+/)
  const filtered = items.filter(f=>{
    if ((kind && f.kind!==kind) || (creative && status(f)!==creative)) return false
    const words = [f.name, f.group, f.detail, f.copy, f.headline, f.id, f.gate, f.topics].join(' ').toLowerCase()
    return terms.every(t=>words.includes(t))
  }).sort((a,b)=>(b.priority||0)-(a.priority||0) || Number(b.kind==='Email demos')-Number(a.kind==='Email demos') || a.name.localeCompare(b.name))
  const visible = filtered.slice(page*perPage, (page+1)*perPage)
  const item = visible.find(f=>keyOf(f)===selected) || visible[0]
  return <>
    <Box sx={{...row,mb:2}}>
      <Typography variant="body2" color="text.secondary" sx={{flex:'1 1 300px'}}>
        {data?.updatedAt ? 'Updated '+new Date(data.updatedAt).toLocaleString()+' · Ranking revision '+data.revision : 'Feature library'}
      </Typography>
      <Button variant="outlined" disabled={busy} onClick={()=>load(true)}>Refresh catalog</Button>
    </Box>
    {error && <Alert severity="error">{error}</Alert>}
    {data?.partial && <Alert severity="warning">Some integration data could not be refreshed. The catalog may be incomplete or out of date.</Alert>}
    {busy && <Typography role="status">Loading features…</Typography>}
    {data && <>
      <Box sx={{...row,mb:1.5}}>
        <TextField size="small" type="search" label="Search features and copy" value={query}
          onChange={e=>{setQuery(e.target.value); reset()}} sx={{flex:'1 1 230px'}} />
        <TextField select size="small" label="Collection" value={kind || 'all'} sx={{minWidth:183}}
          onChange={e=>{setKind(e.target.value==='all'?'':e.target.value); reset()}}>
          <MenuItem value="all">All collections</MenuItem>
          {categories.map(c=><MenuItem key={c} value={c}>{c} ({items.filter(r=>r.kind===c).length})</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Creative" value={creative || 'all'} sx={{minWidth:154}}
          onChange={e=>{setCreative(e.target.value==='all'?'':e.target.value);reset()}}>
          <MenuItem value="all">All statuses</MenuItem>
          {['Copy + GIF','Needs creative','On hold','Unavailable'].map(c=><MenuItem value={c} key={c}>{c}</MenuItem>)}
        </TextField>
        <Button onClick={()=>{setQuery('');setKind('');setCreative('');reset()}}>Clear</Button>
      </Box>
      <Box sx={{ display:'grid', gridTemplateColumns:{xs:'minmax(0,1fr)',md:'minmax(0,1.2fr) minmax(290px,1fr)'}, gap:2, alignItems:'start' }}>
        <Box sx={{...panel,overflowX:'auto'}}>
          <Box sx={{...row,justifyContent:'space-between'}}>
            <Typography variant="body2">{filtered.length ? (page*perPage+1)+'–'+(page*perPage+visible.length)+' of '+filtered.length : 'No matches'}</Typography>
            <Box><Button disabled={!page} onClick={()=>{setPage(page-1);choose()}}>Previous</Button>
              <Button disabled={(page+1)*perPage>=filtered.length} onClick={()=>{setPage(page+1);choose()}}>Next</Button></Box>
          </Box>
          <Box component="table" aria-label="Feature library" sx={{width:'100%',fontSize:14,borderCollapse:'collapse',
            '& td, & th':{textAlign:'left',p:1,borderBottom:'1px solid',borderColor:'divider',overflowWrap:'anywhere'}}}>
            <thead><tr><th>Feature</th><th>Creative</th><th>Rank</th></tr></thead>
            <tbody>{visible.map(f=><Box component="tr" key={keyOf(f)} sx={{bgcolor:f===item?'action.selected':'transparent'}}>
              <td><Button onClick={()=>choose(keyOf(f))} aria-pressed={f===item} sx={{textTransform:'none',p:0,textAlign:'left',justifyContent:'start',minWidth:0}}>{f.name}</Button>
                <Typography display="block" variant="caption" color="text.secondary">{f.group}</Typography></td>
              <td>{status(f)}</td><td>{f.priority || '—'}</td>
            </Box>)}</tbody>
          </Box>
        </Box>
        {item && <Box sx={{...panel,position:{md:'sticky'},top:76,overflowWrap:'anywhere',gridRow:{xs:1,md:'auto'},gridColumn:{md:2}}}>
          <Box sx={row}><Chip label={item.gate} size="small" /><Typography variant="caption">{item.kind}</Typography></Box>
          <Typography component="h2" variant="h6" sx={{my:1}}>{item.name}</Typography>
          {item.kind!=='Email demos' && <Typography variant="body2" color="text.secondary">{item.detail}</Typography>}
          {item.kind==='Agent actions' && <Typography component="code" variant="caption">{item.id}</Typography>}
          {item.demo ? <>
            <Typography fontWeight={700} sx={{mt:1.5}}>{item.headline}</Typography>
            <Typography variant="body2" sx={{my:1}}>{item.copy}</Typography>
            {item.asset ? <Box component="img" src={'/tips/'+item.asset} alt={item.alt} sx={{display:'block',width:'100%',borderRadius:2,mb:1}} /> :
              <Typography variant="body2">Private preview only. This animation is on hold.</Typography>}
            <Typography variant="body2" color="text.secondary">Appears with {item.topics.join(' · ')}</Typography>
            {item.editable ? <>
              <Box sx={{...row,mt:2}}>
                <TextField size="small" label="Priority" type="number" value={draft ?? item.priority}
                  onChange={e=>setDraft(e.target.value)} sx={{width:100}} slotProps={{htmlInput:{min:1,max:100}}} />
                <Button variant="outlined" disabled={busy || !Number.isInteger(+draft) || +draft<1 || +draft>100 || +draft===item.priority}
                  onClick={()=>load(false,{id:item.demo,value:+draft,revision:data.revision})}>Save priority</Button>
              </Box>
              <Typography variant="caption">1–100 starting weight for eligible features. Behavior can change the order. Saving starts a new ranking revision.</Typography>
            </> : <Typography display="block" variant="caption" sx={{mt:1}}>{item.active?'Lead selected by the recipient’s next task.':'Excluded from sending.'}</Typography>}
            {done && <Alert severity="success">{done}</Alert>}
          </> : <Typography variant="body2" sx={{mt:2}}>No approved email copy or animation yet. This entry cannot be sent.</Typography>}
        </Box>}
      </Box>
    </>}
  </>
}
