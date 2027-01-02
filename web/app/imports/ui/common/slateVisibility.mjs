// What a slate card's privacy chip and the canvas header say (components/DisplaySlates.jsx, CanvasToolbar.jsx). "Private"
// only while nobody but its owner can open the slate: openTo is the server's word on that (server/sharing/who-opens.mjs).
export const SLATE_VISIBILITY_WORDS = Object.freeze({
  public: 'Public',
  unlisted: 'Unlisted',
  projectLink: 'Shared by link',
  shared: 'Shared',
  admins: 'You and team admins',
  private: 'Private',
})

/** 'public' | 'unlisted' | 'projectLink' | 'shared' | 'admins' | 'private', for a slate's options, its project's link and openTo. */
export function slateVisibility(options, { projectSharedByLink = false, openTo = null } = {}) {
  if (options?.isPublic) return 'public'
  if (options?.isUnlisted) return 'unlisted'
  if (projectSharedByLink || openTo === 'link') return 'projectLink'
  return openTo === 'shared' || openTo === 'admins' ? openTo : 'private'
}

/** The header's: null while the server has not said who opens a private slate (openTo undefined). It never says "Private" on a guess. */
export function headerVisibility(options, openTo) {
  return openTo === undefined && !options?.isPublic && !options?.isUnlisted ? null : slateVisibility(options, { openTo })
}
