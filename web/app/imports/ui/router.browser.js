// The browser's React Router. web/app/package.json "browser" maps router.js here, and Meteor's
// client bundler honors that.
//
// router.vendor.mjs is React Router's production build cut down to the names the app imports
// (scripts/router-vendor.mjs makes it): Meteor does not tree-shake, and the whole package was about
// 56 KB brotli of every page's first load (2026-12-15). The cut is made from the package's ESM
// build, its `import.meta.hot` (a syntax error in a Meteor client bundle: every page went blank on
// 2026-11-30, train 33b) set to undefined, as the CommonJS production build has it.
// scripts/router-browser-build.test.mjs checks that the copy is up to date with the installed
// package and the app's imports, holds no import.meta, and routes as the package does.
export * from './router.vendor.mjs'
