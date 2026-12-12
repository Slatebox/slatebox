const path = require('node:path')
const { defineConfig } = require('@meteorjs/rspack')
const { dependencies = {} } = require('./package.json')

// Meteor-Rspack builds the app code (client/main.jsx, server/main.js and everything they import);
// Meteor still builds the Atmosphere packages. https://docs.meteor.com/about/modern-build-stack/rspack-bundler-integration
const escape = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// On the server, npm packages stay where Meteor's own bundler left them: required from
// node_modules at run time. Bundled, native ones (sharp) and ones that require by expression
// (express views, svgo) break; tree shaking only pays in the browser.
//
// Only a package name or a subpath without a dot is left external. @meteorjs/rspack 3.0.0 tells
// Meteor about each external by name and mistakes any name with a dot in its last part (opentype.js,
// lodash.omit, slateboxjs/dist/BUILD.json) for a file: Meteor then leaves the package out of the
// server's module tree and the require fails at boot ("Cannot find module 'opentype.js'"), which
// stopped the enterprise code half-loaded. Those few are plain JavaScript or JSON: Rspack bundles them.
const serverPackages = Object.keys(dependencies)
  .filter((name) => !name.includes('.'))
  .map((name) => new RegExp(`^${escape(name)}(/[^.]*)?$`))

module.exports = defineConfig((Meteor) => ({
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
  ...(Meteor.isServer ? Meteor.compileWithMeteor(serverPackages) : {}),
  ...(Meteor.isServer ? { optimization: { minimize: false, concatenateModules: false } } : {}),
}))
