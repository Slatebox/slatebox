// The sources a caller gives the numbers of a page (infographics.update on a slate, infographics.create on a page that waits): only what
// the person said, never read and never said to be (infographics/given-source.mjs).
import { problem } from '../errors.mjs'
import { noSourceName, numbersNamed, sourceAs, sourceName, withSource, withoutSource } from '../../infographics/given-source.mjs'

export const givenSourcesInput = {
  type: 'array', minItems: 1, maxItems: 12,
  description: 'Where numbers come from, only as the person said it. Their mark goes, and the source stands at the foot of the page.',
  items: {
    type: 'object',
    properties: {
      numbers: { type: 'array', minItems: 1, maxItems: 40, items: { type: 'string', minLength: 1, maxLength: 64 }, description: 'As printed ("10,000"), or fact ids. None: every number with no source.' },
      name: { type: 'string', minLength: 1, maxLength: 160, description: 'Its name in words.' },
      url: { type: 'string', minLength: 1, maxLength: 2000, description: 'Its http(s) address: the link, never printed.' },
    },
    additionalProperties: false,
  },
}

/** content with the sources the caller gives its numbers → { content, given: [words for the message] } */
export function sourcedAs(content, principal, sources = []) {
  const given = []
  let next = content
  for (const { numbers, name, url } of sources) {
    const source = sourceAs({ name, url })
    if (!source) throw problem(400, 'invalid_request', 'Give each source its name, its address or both.', { details: { field: 'sources' } })
    const none = noSourceName({ name, url })
    if (none) throw problem(400, 'no_source', `${none} Leave the mark, and ask them in plain words, with no further call, who or what the numbers come from.`, { details: { field: 'sources' } })
    for (const words of [name, url]) if (words) saidByThem(principal, words)
    const named = numbers ? numbersNamed(next, numbers) : { ids: withoutSource(next).map(({ id }) => id) }
    if (named.wrong !== undefined) {
      const like = named.like.slice(0, 12).map(({ id, display, text }) => `${id}: ${display} (${String(text).slice(0, 80)})`).join('; ')
      throw problem(400, 'invalid_request', `"${named.wrong}" names ${!named.several ? 'no number of this page' : 'more than one number of this page'}. In numbers, give the id of the one they mean: ${like}. Where their words do not tell which, ask them in plain words and call nothing more.`, { details: { field: 'sources' } })
    }
    if (!named.ids.length) continue
    next = withSource(next, named.ids, source)
    given.push(`${next.facts.filter(({ id }) => named.ids.includes(id)).map(({ display }) => display).join(', ')}: ${sourceName(source)}`)
  }
  return { content: next, given }
}
// (in Ask Slatebox the person's words are there to read: a source they did not name is not one)
function saidByThem(principal, name) {
  const fold = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  if (principal.theirWords && !` ${fold(principal.theirWords)} `.includes(` ${fold(name)} `)) throw problem(400, 'source_not_given', `The person did not name "${String(name).slice(0, 120)}". Give only a source they said, in their words.`, { details: { field: 'sources' } })
}
