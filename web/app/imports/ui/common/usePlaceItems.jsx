// A place in a menu that connected agents may fill (Agent places: the Present menu, and more later).
// The app names the place; the enterprise code fills `place.<id>` with one renderer for every place
// (enterprise/client/places), which reports its menu rows here and draws its own card beside the menu.
// The app never names a vendor: which agents show, with what words and logo, is data from the server.
// Where enterprise code does not run the slot is empty, so items is [] and the built-in items stay.
//
// Returns { items, view } like useWalkthroughs: spread items into the menu's own list (each is
// { key, label, icon, hint, group: 'agent', run(anchorEl) }) and render view once beside the menu.
import React, { useCallback, useState } from 'react'
import EnterpriseSlot from './EnterpriseSlot'

// The heading the menu draws above the first agent row.
export const PLACE_GROUP_HEADING = 'Make with an agent'

export default function usePlaceItems(place, { enabled = true, ...props } = {}) {
  const [items, setItems] = useState([])
  // A filled slot reports its rows; an empty one (or a closed menu's slate going away) reports none.
  const onItems = useCallback((next) => setItems(Array.isArray(next) ? next : []), [])
  const view = enabled ? <EnterpriseSlot name={`place.${place}`} variant="items" onItems={onItems} {...props} /> : null
  return { items: enabled ? items : [], view }
}
