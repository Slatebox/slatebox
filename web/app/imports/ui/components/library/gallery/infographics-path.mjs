/**
 * /infographics → the library filtered to infographic slates (an infographic is a slate: the infographic format, which
 * library.list filters by), keeping a topic or sort from the address and a search of the person's own (?q=okr finds
 * only infographic slates about OKRs). No kind: they are slates.
 */
export function infographicsPath(search = '') {
  const params = new URLSearchParams(search)
  params.delete('kind')
  if (params.get('q') === 'infographic') params.delete('q')
  params.set('format', 'infographic')
  return `/library?${params.toString()}`
}
