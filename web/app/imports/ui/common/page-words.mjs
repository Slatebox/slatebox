// The fixed words of four later pages: the slate lists, the shape picker, your account and Team settings. Each imports its
// own from here, so they come with that page. Until 2026-12-25 a translation package in every page's first load held them,
// fetched a file of its own and called the server at every start, for one language.
export const SLATE_LIST_WORDS = Object.freeze({
  mySlates: 'My slates',
  mySlatesSubHeader: ' ',
  teamSlates: 'Team slates',
  teamSlatesSubHeader: 'Your team’s slates, and yours shared with the team',
  defaultNewSlateName: 'Untitled slate',
})

export const SHAPE_PICKER_WORDS = Object.freeze({
  searchInputPlaceholder: 'Search For Shapes...',
  searchFinished: 'End of search results.',
})

export const PROFILE_WORDS = Object.freeze({
  header: 'Your account',
  reVerificationNote: 'We send a link to the new address. The one you have stays in use until you open it.',
})

export const TEAM_SETTINGS_WORDS = Object.freeze({
  header: 'Team settings',
  educationHeader: 'Classroom settings',
})
