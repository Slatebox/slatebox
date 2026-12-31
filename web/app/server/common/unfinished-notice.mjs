// What a design still holds in place of something (imports/api/common/design/unfinished.mjs), for the answer to an agent that made a
// file of it: nothing is asked there, so it is said. → [sentence], empty for a slate without a design or with a finished one.
import { readPages } from '../../imports/api/common/design/pages.mjs'
import { unfinishedOn, unfinishedSeen, unfinishedWords } from '../../imports/api/common/design/unfinished.mjs'

export function unfinishedNotice(slate) {
  const pages = readPages(slate?.nodes ?? []).filter(({ real }) => real), left = unfinishedOn(pages)
  return left ? [`${unfinishedWords(left, { alone: pages.length < 2 })} ${unfinishedSeen(left, 'file')}`] : []
}
