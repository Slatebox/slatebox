const path = require('node:path')
const { defineConfig } = require('@meteorjs/rspack')

// Meteor-Rspack builds the app code (client/main.jsx, server/main.js and everything they import);
// Meteor still builds the Atmosphere packages. https://docs.meteor.com/about/modern-build-stack/rspack-bundler-integration
module.exports = defineConfig(() => ({
  module: {
    rules: [
      // The app's .mjs files import siblings without extensions, as Meteor's bundler allows.
      { test: /\.mjs$/, resolve: { fullySpecified: false } },
    ],
  },
  resolve: {
    alias: {
      // imports/ui/router.browser.js names React Router's CommonJS production build by its file,
      // because Meteor's own bundler choked on import.meta.hot in the ESM build. Rspack handles the
      // ESM production build (and can tree-shake it), so hand it that one.
      'react-router/dist/production/index.js$': path.resolve(__dirname, 'node_modules/react-router/dist/production/index.mjs'),
      // server/main.js reads the engine's build stamp by path; the engine's "exports" map omits it.
      'slateboxjs/dist/BUILD.json$': path.resolve(__dirname, 'node_modules/slateboxjs/dist/BUILD.json'),
    },
  },
}))
