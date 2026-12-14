// Skips that a strict run turns into failures (MIT, test support).
//
// A test that needs a real browser skips when Playwright is not installed, so a laptop without it
// still runs the rest of the file. On the build box a browser is always there, and a layout proof
// that quietly skips there would pass a suite while proving nothing. SUITE_REQUIRE_BROWSER=1 makes
// such a skip throw, so the file fails and says why. It is off unless the run sets it: the build box's
// suite runner (roscoe-k8s scripts/slatebox-suite.sh) does not set it yet. The Mongo twin is mongoSkip
// in scripts/rooms-mongo.mjs (SUITE_REQUIRE_MONGO=1).
//   test('…', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => { … })

/** The skip reason, passed through (false when the test can run); throws under SUITE_REQUIRE_BROWSER=1. */
export function browserSkip(reason, env = process.env) {
  if (reason && env.SUITE_REQUIRE_BROWSER === '1')
    throw new Error(`SUITE_REQUIRE_BROWSER=1, but ${reason}: this browser proof cannot run here (npx playwright install chromium)`)
  return reason
}
