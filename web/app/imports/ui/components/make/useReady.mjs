import { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import libraryApi from '../../../api/client/library'
import coursesApi from '../../../api/client/courses'
import { READS, readyCards } from '../../../api/common/make/ready.mjs'

// Each filter's finished ones, read once and kept for a few minutes: what leaves the library leaves this page too. A read that
// failed is asked again the next time the filter opens, and so is one made for somebody else: a team's own are among them.
const KEEP = 5 * 60 * 1000
const kept = new Map()
const who = () => Meteor.userId?.() ?? null
const fresh = (group) => { const one = kept.get(group); return one && one.who === who() && Date.now() - one.at < KEEP ? one : null }
const read = (group) => {
  if (!fresh(group)) {
    const asked = Promise.all(READS[group].map(({ from, ...input }) => (from === 'courses' ? coursesApi.catalog(input) : libraryApi.list(input)))).then((answers) => readyCards(group, answers))
    const one = { at: Date.now(), who: who(), cards: null, asked: asked.then((cards) => { one.cards = cards; return cards }, () => { if (kept.get(group) === one) kept.delete(group); return [] }) }
    kept.set(group, one)
  }
  return kept.get(group)
}

/** { courses: [card], … }: the finished ones of these filters; one still on its way is not there yet, one with nothing is []. */
export default function useReady(groups) {
  const [lists, setLists] = useState(() => Object.fromEntries(groups.map((group) => [group, fresh(group)?.cards]).filter(([, cards]) => cards)))
  const names = groups.join()
  useEffect(() => {
    let live = true
    for (const group of groups) read(group).asked.then((cards) => { if (live) setLists((all) => (all[group] === cards ? all : { ...all, [group]: cards })) })
    return () => { live = false }
  }, [names]) // eslint-disable-line react-hooks/exhaustive-deps
  return lists
}
