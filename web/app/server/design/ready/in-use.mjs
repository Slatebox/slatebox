// Which kinds are made from the finished templates, one line each. A kind that is false here is made as it was before there were
// templates: it is not read as a request for one (kinds.mjs), not laid out (make.mjs servedBy), and no page of it is looked through
// (gallery.mjs). Pages made earlier go on as they are. After a change run scripts/design-gallery-pictures.mjs: a browser has a list of its own.
export const IN_USE = {
  newsletter: true, 'class-newsletter': true, newspaper: true,
  'event-flyer': true, poster: true, 'fundraiser-flyer': true, 'service-flyer': true, 'sale-flyer': true, 'hiring-flyer': true, 'garage-sale-sign': true, 'lost-pet-flyer': true,
  'grand-opening-flyer': true, 'tournament-poster': true, 'real-estate-flyer': true, 'campaign-flyer': true, 'staff-notice': true,
  'birthday-invitation': true, 'wedding-invitation': true, 'party-invitation': true, 'baby-shower-invitation': true, 'graduation-announcement': true, 'birth-announcement': true, 'moving-announcement': true, 'save-the-date': true,
  'social-post': true, 'social-story': true, 'event-post': true, 'sale-post': true, 'holiday-post': true, 'quote-post': true, 'testimonial-post': true,
  menu: true, 'price-list': true, 'drinks-menu': true, 'specials-board': true,
  'presentation-cover': true, 'report-cover': true,
  'birthday-card': true, 'thank-you-card': true, 'holiday-card': true, 'greeting-card': true,
  'business-card': true, resume: true, certificate: true, 'student-award': true,
  // (concerts and the plan of a day are finished and wait for their check on requests nobody here has seen; the others have no pages of their own yet)
  'concert-program': false, 'event-agenda': false, 'funeral-program': false, 'wedding-program': false,
  // (the plan of a week: finished only when it was looked at, and after its check on requests nobody here has seen)
  timetable: false,
  // (vouchers: the same)
  'gift-certificate': false,
}
export const inUse = (kind) => IN_USE[typeof kind === 'string' ? kind : kind?.id] === true
