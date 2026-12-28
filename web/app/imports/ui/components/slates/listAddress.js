import { useCallback, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from '../../router'
import { readListAddress, writeListAddress } from '../../../api/common/slate-kinds.mjs'

/**
 * What a list of slates is asked for, kept in the page's address so Back, a reload and a sent link show the same list:
 * [{ only, not, words, page }, change]. change({ only, not, words, page }, { replace }): the page goes back to the first
 * unless the change names one. Everything else the address says (a project's ?p= and ?tab=) stays.
 */
export function useListAddress() {
  const location = useLocation()
  const navigate = useNavigate()
  const address = useMemo(() => readListAddress(location.search), [location.search])
  const at = useRef(location)
  at.current = location
  const change = useCallback((next, { replace = false } = {}) => {
    const { pathname, search, hash, state } = at.current
    const written = writeListAddress(search, { ...readListAddress(search), page: 1, ...next })
    if (written !== search) navigate({ pathname, search: written, hash }, { replace, state })
  }, [navigate])
  return [address, change]
}
