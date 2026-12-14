<!--
Thanks for contributing! A few things that help this land quickly (CONTRIBUTING.md has more):
- The title is a Conventional Commit: feat(scope): ..., fix(scope): ..., docs: ...
  It becomes the commit subject and the changelog line.
- Rebase on main rather than merging main in.
- Sign off every commit (git commit -s): it says you agree to the Developer Certificate of Origin.
- Security fixes go through a private advisory first (SECURITY.md), not a public pull request.
- A maintainer reviews it, usually within a week. CI on pull requests is informational. Changes
  land through the project's ship script, not the merge button, so an accepted pull request may
  be closed with a link to the commit that landed it, with you as its author.
-->

## What and why

<!-- What changes, for whom, and why. Link the issue: "Fixes #123". -->

## How it was tested

<!-- The tests you ran (for example `npm run test:installer`), and what you checked by hand. -->

## Screenshots

<!-- For anything people will see: before and after screenshots, or a short clip. Delete this
     section if nothing visible changes. -->

## Checklist

- [ ] The title follows Conventional Commits (`type(scope): summary`); a breaking change says so with `!` or a `BREAKING CHANGE:` footer.
- [ ] Every commit is signed off (`git commit -s`) under the [Developer Certificate of Origin](https://developercertificate.org); for `enterprise/`, that includes section 3 of `enterprise/LICENSE`.
- [ ] Tests for the changed code pass locally; new behavior has a test.
- [ ] Docs, READMEs or the `[Unreleased]` notes in the changelog are updated if people will notice the change.
- [ ] MIT code does not import from `enterprise/`.
- [ ] No keys, tokens, settings files or personal data are included.
