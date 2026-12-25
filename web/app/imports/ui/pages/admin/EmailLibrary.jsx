import React, { useEffect, useRef, useState } from 'react'
import { Breakdown } from './AdminCharts'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import MenuItem from '@mui/material/MenuItem'
import TableSortLabel from '@mui/material/TableSortLabel'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { campaignGif, poster, demoText, isDemo, keyOf, meaning, priority, status, perPage } from '../../../api/common/emailLibraryRows.mjs'
import { drawScene, encodeScene } from './emailIllustration.mjs'

const row = { display:'flex', gap:1, flexWrap:'wrap', alignItems:'center' }
const panel = { minWidth:0, bgcolor:'background.paper', border:'1px solid', borderColor:'divider', borderRadius:3, p:2 }

const columns = { name:'Feature', demo:'Demo', status:'Status', priority:'Priority' }
const initial = {kind:'', query:'', use:'', column:'priority', desc:true}
function Thumbnail({item}) {
  const ref=useRef(null)
  useEffect(()=>{
    if(ref.current && item.scene) drawScene(ref.current.getContext('2d'),item,.29)
  },[item])
  if(item.scene) return <canvas width="164" height="89" ref={ref} style={{display:'block',width:'100%'}} />
  return poster(item) ? <img src={poster(item)} style={{display:'block',width:'100%'}} alt="" loading="lazy" /> : null
}

function Preview({item,privateArt}) {
  const [url,setUrl]=useState(null)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    let cancelled=false, objectUrl
    async function load() {
      if(!item.scene && item.asset) {
        const image = campaignGif(item.asset)
        if (!image) throw Error('Invalid demo filename')
        setUrl(image)
        return
      }
      let bytes
      if(item.scene) {
        const canvas=document.createElement('canvas')
        canvas.width=600
        canvas.height=326
        bytes=await encodeScene(canvas,item,()=>cancelled)
      } else if(item.demo) {
        if(!privateArt.has(item.demo)) {
          const gif=await Meteor.callAsync('admin.mail.heldArt',item.demo)
          if(gif) privateArt.set(item.demo,gif)
        }
        if(privateArt.has(item.demo)) bytes=Uint8Array.from(atob(privateArt.get(item.demo)),c=>c.charCodeAt(0))
      }
      if(cancelled)return
      if(!bytes) { setFailed(true);return }
      objectUrl=URL.createObjectURL(new Blob([bytes],{type:'image/gif'}))
      setUrl(objectUrl)
    }
    load().catch(()=>{if(!cancelled)setFailed(true)})
    return ()=>{cancelled=true;if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[item,privateArt])
  return <>
    <Box sx={{borderRadius:2,overflow:'hidden',mb:1,aspectRatio:'600 / 326',bgcolor:'action.hover'}}>
      {url ? <img alt={item.scene?.caption||item.alt} src={url} style={{width:'100%',display:'block'}} onError={()=>setFailed(true)} /> : <Thumbnail item={item} />}
    </Box>
    {failed && <Alert severity="warning">Could not load this animation. Refresh the catalog to try again.</Alert>}
    {url && <Button component="a" href={url} target="_blank" rel="noopener noreferrer">Open GIF</Button>}
  </>
}

export default function EmailLibrary() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [filters, setFilters] = useState(initial)
  const [search,setSearch] = useState('')
  const sequence=useRef(0)
  const media=useRef(new Map())
  const [selected, setSelected] = useState('')
  const [draft, setDraft] = useState(null)
  const [done, setDone] = useState('')
  const {kind,use,column,desc} = filters
  const {items:visible=[],page=0,total=0,categories=[],counts={}}=data||{}
  const item = visible.find(f=>keyOf(f)===selected) || visible[0]
  function choose(id = '') { setSelected(id); setDraft(null); setDone('') }
  function change(patch) {
    if (patch.query!==undefined) setSearch(patch.query)
    setFilters(previous=>({...previous,page:0,focus:null,...patch}))
    choose(patch.focus)
  }
  function showDemo(id) {
    change({...initial,kind:'demos',focus:(data.demoKinds[id]||'Email demos')+'/'+id})
  }
  async function load(view, rebuild = false, edit) {
    const token=++sequence.current
    setBusy(true)
    setError('')
    setDone('')
    try {
      const result = edit ? await Meteor.callAsync('admin.mail.priority',edit,view) : await Meteor.callAsync('admin.mail.library',rebuild,view)
      if(token!==sequence.current)return
      if(!result?.counts)throw Error('Missing page metadata')
      setData(result)
      setDraft(null)
      if(edit)setDone('Priority saved. New comparisons start with this revision.')
    } catch (e) { if(token===sequence.current)setError(e.reason || 'Could not load the library. Try refreshing it.') }
    finally { if(token===sequence.current)setBusy(false) }
  }
  useEffect(()=>{load(filters);return ()=>{sequence.current++}},[filters])
  useEffect(()=>{
    if(search===filters.query)return
    const timer=setTimeout(()=>change({query:search}),240)
    return ()=>clearTimeout(timer)
  },[search,filters.query])
  const direction = desc ? 'desc' : 'asc'
  return <>
    <Box sx={{...row,mb:1}}>
      <Typography variant="body2" color="text.secondary" sx={{flex:'1 1 300px'}}>
        {data?.updatedAt ? 'Updated '+new Date(data.updatedAt).toLocaleString()+' · Ranking revision '+data.revision : 'Feature library'}
      </Typography>
      <Button variant="outlined" disabled={busy} onClick={()=>load(filters,true)}>Refresh catalog</Button>
    </Box>
    {error && <Alert severity="error">{error}</Alert>}
    {data?.partial && <Alert severity="warning">Some integration data could not be refreshed. The catalog may be incomplete or out of date.</Alert>}
    {busy && <Typography role="status">Loading features…</Typography>}
    {data && <>
      <Box sx={{mb:2}}><Breakdown title="Campaign demos"
        rows={Object.entries(counts).map(([label,value])=>({label,value}))} empty="No demos yet." /></Box>
      <Box sx={{...row,mb:1}}>
        <Button variant={!kind&&!use?'contained':'outlined'} onClick={()=>change(initial)}>All entries ({data.entries})</Button>
        <Button variant={kind==='demos'&&!use?'contained':'outlined'} onClick={()=>change({...initial,kind:'demos'})}>Unique demos ({data.demos})</Button>
        {categories.filter(c=>c.name==='Recipes').map(c=>
          <Button key={c.name} variant={kind===c.name?'contained':'outlined'} onClick={()=>change({...initial,kind:c.name})}>
            Recipes ({c.count})
          </Button>)}
        {['Ready','Held','Setup'].map(s=>{
          const count = counts[s]
          return count>0 && <Button key={s} variant={kind==='demos'&&use===s?'contained':'text'}
            onClick={()=>change({...initial,kind:'demos',use:s})}>
            {({Ready:'✓ Campaign ready',Held:'Awaiting release',Setup:'Setup needed'})[s]} ({count})
          </Button>
        })}
      </Box>
      <Typography variant="body2" sx={{mb:1.5}}>
        <strong>Priority runs from 1 to 100. Higher comes first.</strong> Activity can change the order. A dash means no campaign score. Sorting only changes the table.
      </Typography>
      <Box sx={{...row,mb:1.5}}>
        <TextField size="small" type="search" label="Search features and copy" value={search}
          onChange={e=>setSearch(e.target.value)} sx={{flex:'1 1 230px'}} />
        <TextField select size="small" label="Collection" value={kind || 'all'} sx={{minWidth:183}}
          onChange={e=>change({kind:e.target.value==='all'?'':e.target.value,use:''})}>
          <MenuItem value="all">All collections</MenuItem>
          <MenuItem value="demos">Unique demos ({data.demos})</MenuItem>
          {categories.map(c=><MenuItem key={c.name} value={c.name}>{c.name} ({c.count})</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Status" value={use || 'all'} sx={{minWidth:154}}
          onChange={e=>change({use:e.target.value==='all'?'':e.target.value})}>
          <MenuItem value="all">All statuses</MenuItem>
          {data.choices
            .map(s=><MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
        <Button onClick={()=>change(initial)}>Clear</Button>
      </Box>
      <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',md:'minmax(0,1.55fr) minmax(286px,1fr)'},gap:2,alignItems:'start'}}>
        <Box sx={{...panel,overflowX:'auto',px:{xs:1,sm:2}}}>
          <Box sx={{...row,justifyContent:'space-between'}}>
            <Typography variant="body2" aria-live="polite">{total ? (page*perPage+1)+'–'+(page*perPage+visible.length)+' of '+total : 'No matches'}</Typography>
            <Box><Button disabled={!page||busy} onClick={()=>{change({page:page-1})}}>Previous</Button>
              <Button disabled={(page+1)*perPage>=total||busy} onClick={()=>{change({page:page+1})}}>Next</Button></Box>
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
            <tbody>{visible.map(f=><Box component="tr" key={keyOf(f)} onClick={()=>choose(keyOf(f))}
              sx={{bgcolor:f===item?'action.selected':'transparent',cursor:'pointer','&:hover':{bgcolor:'action.hover'}}}>
              <td><Box sx={{maxWidth:90,minWidth:56,borderRadius:1,overflow:'hidden',mb:.5}}><Thumbnail item={f} /></Box>
                <Button aria-pressed={f===item} sx={{textTransform:'none',p:0,textAlign:'left',justifyContent:'start',minWidth:0,lineHeight:1.4}}>{f.name}</Button>
                <Typography display="block" variant="caption" color="text.secondary">{f.group}</Typography></td>
              <td>{isDemo(f) ? demoText(f) : f.scene?.sample || f.scene?.to || f.demoName || '—'}</td>
              <td style={{whiteSpace:'nowrap'}} title={meaning[status(f)]}>{f.active ?
                <Box component="span" role="img" aria-label="Campaign ready" sx={{display:'inline-grid',placeItems:'center',width:21,height:21,borderRadius:'50%',bgcolor:'success.main',color:'success.contrastText',fontWeight:700}}>✓</Box>
                : status(f)}</td><td>{priority(f) ?? '—'}</td>
            </Box>)}</tbody>
          </Box>
        </Box>
        {item && <Box sx={{...panel,position:{md:'sticky'},top:76,overflowWrap:'anywhere',gridRow:{xs:1,md:'auto'},gridColumn:{md:2}}}>
          <Box sx={row}><Chip label={item.gate} size="small" /><Typography variant="caption">{item.kind}</Typography></Box>
          <Typography component="h2" variant="h6" sx={{my:1}}>{item.name}</Typography>
          {!isDemo(item) && !item.scene && <Typography variant="body2" color="text.secondary">{item.detail}</Typography>}
          {item.kind==='Agent actions' && <Typography component="code" variant="caption">{item.id}</Typography>}
          <Typography variant="body2" sx={{my:1}}>{meaning[status(item)]}</Typography>
          {item.id==='kit-sharepoint-diagram' && !item.active &&
            <Typography variant="body2">Requires the SharePoint and OneDrive import rollout.</Typography>}
          {item.audience && <Typography variant="body2" sx={{mb:1}}>Team members · {item.audience}</Typography>}
          {item.librarySlug && /^[a-z0-9-]+$/.test(item.librarySlug) &&
            <Button href={'/library/'+item.librarySlug} target="_blank" rel="noopener noreferrer">Open in Library</Button>}
          {item.scene && <>
            {item.scene.sample && <Typography fontWeight={700} sx={{my:1}}>{item.scene.sample}</Typography>}
            <Typography variant="body2" sx={{mb:1}}>{item.scene.caption}</Typography>
            <Preview key={keyOf(item)} item={item} privateArt={media.current} />
            <Typography display="block" variant="caption">Illustrated example · No external action is run</Typography>
            {(item.related||item.demo) && <Button onClick={()=>showDemo(item.related||item.demo)}>Email demo · {item.demoName}</Button>}
          </>}
          {!item.scene && item.headline && <>
            <Typography fontWeight={700} sx={{mt:1.5}}>{item.headline}</Typography>
            <Typography variant="body2" sx={{my:1}}>{item.copy}</Typography>
            <Preview key={keyOf(item)} item={item} privateArt={media.current} />
            {item.topics?.length > 0 && <Typography variant="body2" color="text.secondary">Appears with {item.topics.join(' · ')}</Typography>}
            {item.editable ? <>
              <Box sx={{...row,mt:2}}>
                <TextField size="small" label="Priority" type="number" value={draft ?? item.priority}
                  onChange={e=>setDraft(e.target.value)} sx={{width:100}} slotProps={{htmlInput:{min:1,max:100}}} />
                <Button variant="outlined" disabled={busy || !Number.isInteger(+draft) || +draft<1 || +draft>100 || +draft===item.priority}
                  onClick={()=>load({...filters,focus:keyOf(item)},false,{id:item.demo,value:+draft,revision:data.revision})}>Save priority</Button>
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
