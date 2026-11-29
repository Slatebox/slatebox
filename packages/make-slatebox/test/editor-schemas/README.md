# Make editor schemas (vendored)

Unmodified copies of the JSON schemas Make's Apps SDK VS Code extension validates app files with,
from https://github.com/integromat/vscode-apps-sdk at commit
`6ff5f3dd9960ccbeb24de3beb1cca935de89eaa0`:

- `syntaxes/imljson/schemas/*.json` (the IMLJSON code files)
- `syntaxes/local-development/schemas/makecomapp.schema.json` (`makecomapp.json`)

License: MIT-style, Copyright (c) 2022 Celonis, Inc. (see [LICENSE.md](LICENSE.md)). The test in
`../make-app.test.mjs` maps each file to its schema the way the extension's `jsonValidation` does.
