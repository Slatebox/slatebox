// The same question about many things at once: what is asked in one turn is read in one go. A list of a person's projects asks
// for their role in each, and a page has as many of those as it has projects.
// Nothing is kept: what is asked after the reading began is read by itself. Pure Node, no Meteor.

/**
 * load(keys, group) → a Map, a key it leaves out answers null; one that fails fails everyone it was asked for.
 * → ask(group, key): only what is asked for the same group goes together.
 */
export function askedTogether(load) {
  const groups = new Map()
  return (group, key) => new Promise((resolve, reject) => {
    if (!groups.has(group)) {
      const asked = new Map()
      groups.set(group, asked)
      setImmediate(async () => {
        groups.delete(group)
        try {
          const found = await load([...asked.keys()], group)
          for (const [one, all] of asked) for (const { resolve: answer } of all) answer(found.get(one) ?? null)
        } catch (error) {
          for (const all of asked.values()) for (const { reject: fail } of all) fail(error)
        }
      })
    }
    const asked = groups.get(group)
    if (!asked.has(key)) asked.set(key, [])
    asked.get(key).push({ resolve, reject })
  })
}
