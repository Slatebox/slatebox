/**
 * /presentations → the library with Presentations chosen (kind presentation), keeping a topic or sort from the address and a
 * search of the person's own (?q=okr finds only presentations about OKRs). Another kind or a format in the address is dropped.
 */
export function presentationsPath(search = '') {
  const params = new URLSearchParams(search)
  params.delete('kind')
  params.delete('format')
  params.set('kind', 'presentation')
  return `/library?${params.toString()}`
}
