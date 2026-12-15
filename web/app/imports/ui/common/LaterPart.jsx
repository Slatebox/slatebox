// One part of a page from a chunk that loads later (later-parts.mjs loadOnce): nothing until the chunk has arrived,
// then `part` of it with the props. Its own state holds the module, so the chunk's arrival renders this part alone,
// never the page around it again. A chunk already here (loaded()) draws in the first render.
import React, { useEffect, useState } from 'react'
import { keepLoading } from './later-parts.mjs'

export default function LaterPart({ load, part = 'default', ...props }) {
  const [mod, setMod] = useState(() => load.loaded())
  // asked again a little later while it fails (later-parts.mjs keepLoading): a part mounted offline shows once back online
  useEffect(() => (mod ? undefined : keepLoading(load, (arrived) => setMod(() => arrived))), [mod, load])
  const Part = mod?.[part]
  return Part ? <Part {...props} /> : null
}
