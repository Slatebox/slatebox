module.exports = {
  env: {
    browser: true,
    es2021: true,
    node: true,
  },
  extends: ['plugin:react/recommended', 'airbnb', 'prettier'],
  parserOptions: {
    ecmaFeatures: {
      jsx: true,
    },
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
  plugins: ['react'],
  rules: {
    'import/no-unresolved': ['error', { ignore: ['^meteor/', '^/'] }],
    'import/order': 0,
    'react/prop-types': 0,
    'react/jsx-props-no-spreading': 0,
    // airbnb's restricted syntax, plus: a tracker gives back its data synchronously (useTracker(async ...)
    // only ever returns a promise). Guarded in scripts/no-async-trackers.test.mjs too.
    'no-restricted-syntax': [
      'error',
      'ForInStatement',
      'ForOfStatement',
      'LabeledStatement',
      'WithStatement',
      {
        selector: "CallExpression[callee.name='useTracker'] > :function[async=true]",
        message: 'useTracker(async ...) returns a promise, never the data: read minimongo synchronously, put async work in an effect.',
      },
      {
        selector: "CallExpression[callee.name='withTracker'] > :function[async=true]",
        message: 'withTracker(async ...) returns a promise, never the data.',
      },
      {
        selector: "CallExpression[callee.object.name='Tracker'][callee.property.name='autorun'] > :function[async=true]",
        message: 'Tracker.autorun(async ...) stops tracking at its first await: keep the autorun synchronous.',
      },
    ],
  },
}
