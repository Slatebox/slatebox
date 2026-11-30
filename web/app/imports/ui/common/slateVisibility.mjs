// What a slate card's privacy chip says (components/DisplaySlates.jsx). A slate in a project that is
// shared by its link opens for anyone with that link, so it is not "Private" there.
export const SLATE_VISIBILITY_WORDS = Object.freeze({
  public: 'Public',
  unlisted: 'Unlisted',
  projectLink: 'Shared by link',
  private: 'Private',
})

/** 'public' | 'unlisted' | 'projectLink' | 'private', for a slate's options and its project's link. */
export function slateVisibility(options, { projectSharedByLink = false } = {}) {
  if (options?.isPublic) return 'public'
  if (options?.isUnlisted) return 'unlisted'
  if (projectSharedByLink) return 'projectLink'
  return 'private'
}
