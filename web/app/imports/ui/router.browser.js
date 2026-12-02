// The browser's React Router. web/app/package.json "browser" maps router.js here, and Meteor's
// client bundler honors that.
//
// Meteor bundles a package from its "module" build, and React Router 7's ESM build contains
// `import.meta.hot`, which is a syntax error in a Meteor client bundle (every page went blank on
// 2026-11-30, train 33b). The package's CommonJS production build has the same API without it.
// scripts/router-browser-build.test.mjs checks that this file is still in the installed package,
// holds no import.meta, and exports every name the app imports.
// eslint-disable-next-line import/extensions -- the exact file, not a resolved guess
export * from 'react-router/dist/production/index.js'
