// Where this page load started (its address and referrer), read when the first load runs, before the router can change
// the address (/ moves to /new, a sign-in return drops its query). The growth beacon (GrowthBeacon.jsx) loads after the
// page and reports the landing from here, as it read it itself when it was part of the first load.
export const LANDING = Object.freeze(typeof window === 'undefined'
  ? { search: '', path: '/', referrer: '' }
  : { search: window.location.search, path: window.location.pathname, referrer: document.referrer })
