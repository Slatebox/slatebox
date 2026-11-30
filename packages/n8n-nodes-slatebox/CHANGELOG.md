# Changelog

## 0.1.3

- Published from GitHub with npm provenance. 0.1.2 was tagged but never reached npm: `npm test` ran
  `node --test test/`, which Node 24 (the publish workflow's) reads as a module path rather than a
  folder; it now names the test files.

## 0.1.2

- Published from GitHub with npm provenance. 0.1.1 was tagged but never reached npm: its lock file
  was written without peer dependencies, which the publish workflow's `npm ci` refuses.

## 0.1.1

- Published from GitHub with npm provenance.

## 0.1.0

- First release: the Slatebox node (create a slate from text or an outline, find slates, get a
  share link, add sticky notes, add a board row, ask the Slatebox agent to draw, create a
  presentation) and the Slatebox Trigger (new slate, polling), with the Slatebox API credential.
