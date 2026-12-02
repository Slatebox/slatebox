// The one place the app takes React Router from. Pages and components import it from here
// (enterprise/ code as /imports/ui/router), never from the package itself.
//
// Under Node (the tests) this is the package as published. In the browser, the "browser" field of
// web/app/package.json swaps in router.browser.js. See that file for why.
export * from 'react-router'
