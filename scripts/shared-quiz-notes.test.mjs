// The same quiz where it is no step of a course: somebody tried it and only shared its slate. Whoever reads or answers it gets
// what a learner of a course gets: every test of check-step-notes.test.mjs holds, but for the way in by the course.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-quiz-notes.test.mjs
globalThis.chipsLieIn = 'yes'
globalThis.quizAlone = true
await import('./check-step-notes.test.mjs')
