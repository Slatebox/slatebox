// What the start page says once a choice is picked and nothing is typed yet: its size, or an example of an answer.
import { saidSize, sizeOf } from '../design/sizes.mjs'

export function pickedLine(row) {
  const size = row && sizeOf(row.page)
  return size ? `${saidSize(size)}. Change the size any time.` : row?.hint ? `For example: ${row.hint}` : ''
}
