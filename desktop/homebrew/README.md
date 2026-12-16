# Slatebox Desktop for Homebrew Cask

The [existing tap](https://github.com/Slatebox/homebrew-tap) builds the preview locally. This directory prepares a separate submission to [Homebrew Cask](https://github.com/Homebrew/homebrew-cask) for the prebuilt Mac application. Run these commands from the desktop directory on a Mac with Node.js 24 or later and Apple's command line tools.

## Rehearse locally

```sh
(cd client && npm ci --workspaces=false --include=dev --ignore-scripts && npm test)
node homebrew/prepare.mjs --rehearse
```

The new `dist/rehearsal-*` directory contains ZIPs for Apple silicon and Intel, SHA256SUMS and a local-only cask. The rehearsal uses ad hoc signatures and file URLs. Keep these files local.

## Prepare a distribution build

Use a clean checkout. In Keychain Access, install the **Developer ID Application** signing identity with its private key. Save a [notarytool Keychain profile](https://github.com/electron/notarize#usage-with-keychain-credentials) using `xcrun notarytool store-credentials`. Set `SLATEBOX_MAC_IDENTITY` to the full certificate name and `SLATEBOX_NOTARY_PROFILE` to the profile name. Keep private keys and credentials in Keychain.

```sh
node homebrew/prepare.mjs --release
```

This submits both architectures to Apple via Electron Packager. It checks the bundle ID, version, minimum OS, CPU, signature, stapled ticket and Gatekeeper approval before generating the cask. Only use a run that prints “Verified release candidate”. Nothing is published automatically.

1. Test both builds on their respective hardware. From the output directory run `shasum -a 256 -c SHA256SUMS`.
2. Publish both ZIPs and SHA256SUMS on a GitHub release in Slatebox/slatebox tagged `desktop-vX.Y.Z` at the build commit. The version comes from client/package.json. Keep the server's release as the repository default. Use a new version for changed bytes.
3. Check the current [package acceptance policy](https://docs.brew.sh/Package-Acceptance-Policy) and [cask criteria](https://docs.brew.sh/Acceptable-Casks). Check the upstream creation date and reach with `gh api repos/Slatebox/slatebox --jq '{created_at,stargazers_count,forks_count,subscribers_count}'`. Apply the self-submission criteria to a project-owned contribution.
4. Copy the generated `Casks/s/slatebox.rb` to the same path on a branch of Homebrew/homebrew-cask. Follow the [current PR instructions](https://docs.brew.sh/How-To-Open-a-Homebrew-Pull-Request), including human review and AI disclosure. Use a clean test Mac without the preview installed. Verify the public downloads with `brew audit --cask --new --online slatebox`, `brew style --cask slatebox`, `brew livecheck --cask slatebox` and `brew install --cask slatebox`. Launch it and test removal with `brew uninstall --cask slatebox`. Avoid `--zap` on a user's machine because it removes app preferences and login state.
