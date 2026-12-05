// The Meteor method names for free Slatebox Pro for teachers and staff (server/education/meteor.js),
// shared by the page and the server.
export const EDUCATION_METHODS = Object.freeze({
  status: 'education.status',
  // whether Share to Google Classroom is open in the share dialog (imports/api/education/classroom-scope.mjs)
  classroomHint: 'education.classroomHint',
  start: 'education.start',
  confirm: 'education.confirm',
  signIn: 'education.signIn',
  request: 'education.request',
  // Slatebox staff's educator mode (staff-mode.mjs): the account menu's toggle
  staffMode: 'education.staffMode',
  adminQueue: 'education.admin.queue',
  adminDecide: 'education.admin.decide',
  adminSearch: 'education.admin.search',
  adminGrant: 'education.admin.grant',
  adminRevoke: 'education.admin.revoke',
  adminDomains: 'education.admin.domains',
  adminSetDomain: 'education.admin.setDomain',
})

// The page's words (US spelling; "agent", not "AI"). The confirmation every way of verifying asks for.
export const EDUCATION_WORDS = Object.freeze({
  title: 'Education',
  badge: 'Education',
  lead: 'Slatebox is free for teachers and school staff with a school email address: everything in Slatebox Pro, with no card.',
  attest: 'I teach or work at this school. I am not a student.',
  emailLabel: 'Your school email address',
  send: 'Send me a link',
  signInGoogle: 'Use my school Google sign-in',
  signInMicrosoft: 'Use my school Microsoft sign-in',
  notRecognized: 'My school isn\'t recognized',
  schoolName: 'School name',
  website: 'School website',
  country: 'Country (two letters, such as US)',
  track: 'School type',
  tracks: Object.freeze({ k12: 'K-12', 'higher-ed': 'College or university' }),
  role: 'Your role',
  roles: Object.freeze({ teacher: 'Teacher', staff: 'Staff', faculty: 'Faculty', administrator: 'Administrator', librarian: 'Librarian', other: 'Other' }),
  sendRequest: 'Send to Slatebox',
  verified: (renewsBy) => `Verified. Everything in Slatebox Pro is yours, with no card. Renew by ${renewsBy}.`,
  grace: (renewsBy) => `Your free access needed renewing on ${renewsBy}. Renew it now to keep it.`,
  pending: 'Check your school inbox for a link from Slatebox. It works once, for 24 hours.',
  review: 'A person at Slatebox is checking your school, usually within two working days.',
  denied: 'Slatebox could not verify this school. You can try another school address.',
  revoked: 'Your free access for teachers and staff was turned off. Contact us if you think this is wrong.',
  lapsed: 'Your free access for teachers and staff needs renewing.',
  renew: 'Renew',
  ownKey: 'Past the month\'s amount, add your own key in Credits. You are never asked to pay.',
  // students: classroom mode, never a payment
  students: 'Students: you use Slatebox for free in your teacher\'s class. Ask your teacher for the class link. At 13 and over, sign in with your school Google or Microsoft account if your school allows it.',
  confirmTitle: 'Confirm you teach or work at a school',
  confirm: 'Confirm',
  notHere: 'Free Slatebox Pro for teachers and staff is part of Slatebox Cloud.',
})

// The way in for a teacher not verified yet (owner, 2026-12-05: "how can a user ... request free slatebox with their
// education email?"): the account menu's row, the Slatebox Pro sheet's line and Ask Slatebox's card all open Profile ›
// Education, where the school email gets a link.
export const TEACH_ENTRY = Object.freeze({
  path: '/profile?tab=education',
  menu: 'I teach: free Pro',
  sheet: 'Teacher or school staff? Verify your school email',
  sheetHint: 'Slatebox Pro is free for teachers and school staff.',
})
