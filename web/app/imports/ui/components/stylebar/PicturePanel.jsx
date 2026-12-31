// The picture row of a note's More: fetched when More opens (NoteBar.jsx), not with the canvas.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import PayNotice from '../PayNotice'
import CONSTANTS from '../../../api/common/constants'
import useOutsideSearch, { SEARCH_NOT_HERE, slateHere } from './useOutsideSearch'
import { focusInto } from './parts'
import { museumPicturesHere } from '../../../api/common/design/parts.mjs'
import { NO_WEB_PICTURES, NOTE_CREDIT_LINE, guestPicturesHere, WEB_PICTURES_LINE, WEB_PICTURES_MORE, READ_OUT, foundLine, withMore, nothingFound, OPEN_PICTURES_LINE, PICTURES_OFF, SEARCH_COUNTS, SEARCH_FAILED } from '../../../api/common/picture-words.mjs'

/** The words that say what a note's photo shows, for a screen reader: saved when the box is left, or with Enter. */
function PhotoWords({ held, onSave }) {
  const [words, setWords] = React.useState(held)
  const save = () => { if (words.trim() !== held) onSave(words) }
  return (
    <label className="sb-field" style={{ display: 'block', marginTop: 10 }}>
      <span className="sb-label">What the picture shows</span>
      <input type="text" value={words} maxLength={300} placeholder="For people who use a screen reader" onChange={(e) => setWords(e.target.value)} onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }} />
    </label>
  )
}

/**
 * Picture: search (on the server, behind the meter), pick one, or remove the one there. credit: the credit and license of the
 * picture the note shows now (picture-credit.mjs), or null. A picture from the open collections is copied into this
 * server's store when it is picked (images.use), and its credit goes on the note with it.
 * canAsk: whether this person has Ask Slatebox here, which can draw what no search finds.
 * onOwn: opens the picker for the person's own photo (none where the studio is off); words, onWords: the photo's words.
 */
export default function PicturePanel({ hasPicture, credit = null, canAsk = false, onPick, onRemove, onRegister, onOwn = null, words = '', onWords = null }) {
  const panel = React.useRef(null)
  // Its code can arrive a moment after the row was pressed: the keyboard follows into it then too.
  React.useEffect(() => { const pop = panel.current?.closest('.sb-pop, .sb-sheet'); if (pop?.contains(document.activeElement)) focusInto(pop) }, [])
  const [query, setQuery] = React.useState('')
  const [results, setResults] = React.useState({ items: [], more: false, page: 0, query: '' })
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState('')
  const [none, setNone] = React.useState('')
  // a refusal by the meter (no Pro, the included amount used up): the pay sheet in place, then this search again
  const [refused, setRefused] = React.useState(null)
  const [adding, setAdding] = React.useState(null)
  // Only the web's pictures where the museums' are off (design/parts.mjs): asked for and shown as before them
  const museums = museumPicturesHere()
  // whether the operator turned the search off: said in place of the box, never a box that cannot search
  const [off, setOff] = React.useState(false)
  // whether this person may search from this slate (null: not known yet), and there is a search to show them
  const mayAsk = useOutsideSearch()
  const searchOffered = mayAsk && !off
  // the museums' pictures, each with its credit; else the web's
  const credited = results.items.length > 0 && results.items.every((item) => item.credit)
  // a guest reads what an account brings here before they type a word
  const who = Meteor.user()
  const guest = !who || who.isAnonymous === true
  React.useEffect(() => {
    let live = true
    // a guest is asked to register when they search, so only a signed-in person's "no" means off
    const user = Meteor.user()
    if (museums && user && !user.isAnonymous) {
      Meteor.callAsync(CONSTANTS.methods.images.searchReady, { shareId: slateHere() }).then((ready) => { if (live) setOff(ready === false) }).catch(() => {})
    }
    return () => { live = false }
  }, [museums])
  async function pick(item) {
    if (adding) return
    if (!item.id) { onPick(item); return }
    setAdding(item.id)
    setProblem('')
    try {
      const kept = await Meteor.callAsync(CONSTANTS.methods.images.use, { id: item.id, shareId: slateHere() })
      onPick({ link: kept.url, title: item.title, image: { width: kept.width, height: kept.height }, credit: kept.credit })
    } catch (err) {
      setProblem(err.reason || 'That picture could not be added just now. Try another one.')
    } finally { setAdding(null) }
  }
  async function search(page = 0) {
    const q = page === 0 ? query.trim() : results.query
    if (!q || busy) return
    setBusy(true)
    setProblem('')
    setNone('')
    setRefused(null)
    try {
      const res = await Meteor.callAsync(CONSTANTS.methods.images.search, { query: q, page, shareId: slateHere(), ...(page > 0 && results.items.some((item) => item.id) && { open: true }) })
      setResults((prev) => ({ items: page === 0 ? res.items : withMore(prev.items, res.items), more: res.more, page, query: q, notice: res.notice || '' }))
      if (!res.items.length && page === 0) {
        const draw = museums && canAsk && await Meteor.callAsync('workshops.account', { shareId: slateHere() }).then((account) => account?.canGenerate === true, () => false)
        setNone(museums ? nothingFound(q, { draw }) : NO_WEB_PICTURES)
      }
    } catch (err) {
      // what another word found is no answer to this one
      if (page === 0) setResults({ items: [], more: false, page: 0, query: q })
      if (err.error === 'register') onRegister?.()
      setProblem(err.reason || SEARCH_FAILED)
      if (err.details?.pay) setRefused({ error: err.error, reason: err.reason, details: err.details, page })
    } finally { setBusy(false) }
  }
  return (
    <div ref={panel} className="sb-pictures">
      {onOwn && <button type="button" className="sb-quiet" style={{ width: '100%', minHeight: 40, marginBottom: 10 }} onClick={onOwn}>{hasPicture ? 'Replace with your photo' : 'Use your own photo'}</button>}
      {mayAsk === false && <p className="sb-value" style={{ margin: 0 }}>{SEARCH_NOT_HERE}</p>}
      {mayAsk && off && <p className="sb-value" style={{ margin: 0 }}>{PICTURES_OFF}</p>}
      {searchOffered && <form className="sb-field" style={{ display: 'flex', gap: 6 }} onSubmit={(e) => { e.preventDefault(); search(0) }}>
        <input type="search" aria-label="Search for a picture" placeholder="Search for a picture" value={query} data-autofocus=""
          onChange={(e) => setQuery(e.target.value)} />
        <button type="submit" className="sb-primary" disabled={busy || !query.trim()}>{busy ? 'Searching…' : 'Search'}</button>
      </form>}
      {searchOffered && !(guest && problem) && <p className="sb-value" data-pictures-first="" style={{ margin: '6px 0 0', fontSize: 12 }}>{guest ? guestPicturesHere() : SEARCH_COUNTS}</p>}
      {problem && <p className="sb-error" role="alert">{problem}</p>}
      {none && <p className="sb-value" role="status" data-pictures-none="" style={{ overflowWrap: 'anywhere' }}>{none}</p>}
      {refused && <PayNotice plain refusal={refused} from="pictures" retry={() => search(refused.page)} />}
      <span role="status" data-pictures-count="" style={READ_OUT}>{results.items.length > 0 && !busy ? foundLine(results.items.length) : ''}</span>
      {/* above them, so that it is read before one is picked, on a phone too */}
      {results.items.length > 0 && !credited && <p className="sb-value" data-pictures-line="" style={{ margin: '8px 0 0', fontSize: 12 }}>{WEB_PICTURES_LINE} <a href={WEB_PICTURES_MORE.href} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>{WEB_PICTURES_MORE.label}</a></p>}
      {results.items.length > 0 && (
        <div className="sb-results" role="group" aria-label="Pictures found">
          {results.items.map((item) => (
            <button key={item.id || item.link} type="button" aria-disabled={Boolean(adding) || undefined} title={item.credit ? `${item.title} (${item.credit.source}, ${item.credit.license})` : undefined}
              aria-label={`Use picture: ${item.title || 'untitled'}${item.credit ? `, ${item.credit.source}, ${item.credit.license}` : ''}`} onClick={() => pick(item)}>
              <img src={item.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" />
            </button>
          ))}
        </div>
      )}
      {adding && <p className="sb-value" role="status" style={{ margin: '6px 0 0', fontSize: 12 }}>Adding the picture…</p>}
      {credited && <p className="sb-value" data-pictures-line="" style={{ margin: '6px 0 0', fontSize: 12 }}>{`${OPEN_PICTURES_LINE} ${NOTE_CREDIT_LINE}${results.notice ? ` ${results.notice}` : ''}`}</p>}
      {credit && <p className="sb-value" data-picture-credit="" style={{ margin: '8px 0 0', fontSize: 12 }}>This picture: {credit.line} <a href={credit.page} target="_blank" rel="noopener noreferrer">See where it is from</a></p>}
      {hasPicture && onWords && <PhotoWords held={words} onSave={onWords} />}
      <div className="sb-actions" style={{ marginTop: 8 }}>
        {results.more && <button type="button" className="sb-quiet" aria-disabled={busy || undefined} onClick={() => search(results.page + 1)}>More pictures</button>}
        {hasPicture && <button type="button" className="sb-quiet" onClick={onRemove}>Remove picture</button>}
      </div>
    </div>
  )
}
