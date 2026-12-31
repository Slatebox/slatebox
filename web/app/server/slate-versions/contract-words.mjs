// What versions.list says on a server that keeps versions by itself (imports/api/common/kept-versions-flag.mjs). The generated files say it
// too; where it is turned off, and in the listed tools, the description (actions/slate-versions.mjs) says nothing of it. Pure.
// "One is kept", not "keeps one": describe's search counts words, and one more "keep" moved the answer to another request.

/** action id → [what its description says, what it says there], each once in it (scripts/slate-auto-versions.test.mjs). */
export const KEPT_VERSIONS_WORDS = Object.freeze({
  'versions.list': [
    ['A version is kept when somebody undoes',
      'One is kept while the slate is worked on (as it was before the first save in every ten minutes; after three hours one an hour, and fewer of a very large slate), when somebody undoes'],
    ['those kept before notes were removed while the slate had', 'those Slatebox kept while the slate had'],
  ],
})

const each = (id, text, from, to) => (KEPT_VERSIONS_WORDS[id] ?? []).reduce((said, pair) => said.replace(pair[from], () => pair[to]), text)
/** The registry's actions as that server has them (actions/index.mjs). */
export const withKeptVersions = (action) => (Object.hasOwn(KEPT_VERSIONS_WORDS, action.id) ? Object.freeze({ ...action, description: each(action.id, action.description, 0, 1) }) : action)
/** And back: a listed tool says what it says everywhere (actions/agent-surface.mjs). */
export const withoutKeptVersions = (id, text) => each(id, text, 1, 0)
