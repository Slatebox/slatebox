// What a first visit downloads: the modules reachable from the browser's entry (client/main.jsx) by static
// imports. Heavy tools a first visit never opens load with import() when first used (perf/client-bundle),
// and this keeps them there: the JSON editor of the AI conversation editor, the template editor's Markdown
// editor, the uploader, and the pages a slate's first paint never shows. scripts/check-client-bundle.mjs
// measures the built bundle; this says why it stays small.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "../web/app");
const extensions = ["", ".js", ".jsx", ".mjs", ".ts", ".tsx", "/index.js", "/index.jsx"];
const file = (base) => extensions.map((ext) => base + ext).find((path) => existsSync(path) && statSync(path).isFile());

/** Every module statically reachable from `entry`: the app's own files, and the packages they name. */
function reachable(entry) {
  const files = new Set();
  const packages = new Set();
  const queue = [entry];
  while (queue.length) {
    const at = queue.pop();
    if (files.has(at)) continue;
    files.add(at);
    const source = readFileSync(at, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    // Static imports and re-exports only: import('…') is what loads later.
    for (const [, spec] of source.matchAll(/^\s*(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
      if (spec.startsWith(".")) {
        const found = file(join(dirname(at), spec));
        if (found && /\.(m?js|jsx|tsx?)$/.test(found)) queue.push(found);
      } else if (!spec.startsWith("meteor/") && !spec.startsWith("/")) {
        packages.add(spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);
      }
    }
  }
  return { files, packages };
}

const { files, packages } = reachable(join(app, "client/main.jsx"));
const own = (path) => files.has(join(app, path));

test("the first load reaches the canvas, the start page and My Slates", () => {
  assert.ok(own("imports/ui/pages/Canvas.jsx"));
  assert.ok(own("imports/ui/pages/MySlates.jsx") || own("imports/ui/pages/MySlates.js"));
  assert.ok(own("imports/ui/pages/GetStarted.jsx"));
  assert.ok(packages.has("slateboxjs"));
});

test("heavy tools a first visit never opens are not in the first load", () => {
  for (const heavy of ["vanilla-jsoneditor", "react-markdown-editor-lite", "markdown-it", "dropzone"]) {
    assert.ok(!packages.has(heavy), `${heavy} is reached by a static import from client/main.jsx`);
  }
});

test("pages a slate's first paint never shows load when their route is first opened", () => {
  // The template gallery is gone (the shared library replaced it): its pages give way to the library's.
  for (const page of ["imports/ui/pages/LibraryReview.jsx", "imports/ui/pages/MyLibrary.jsx", "imports/ui/components/library/review/ReviewPanel.jsx",
    "imports/ui/components/library/PublishDialog.jsx", "imports/ui/pages/Present.jsx", "imports/ui/pages/OAuthConsent.jsx",
    "imports/ui/pages/DecisionWorkshopPage.jsx", "imports/ui/pages/AdminTools.jsx", "imports/ui/components/brand/BrandKitEditor.jsx",
    "imports/ui/pages/TeamSettings.jsx", "imports/ui/pages/Profile.jsx", "imports/ui/pages/Team.jsx"]) {
    assert.ok(existsSync(join(app, page)), page + " exists");
    assert.ok(!own(page), page + " is in the first load");
  }
});

// Daily (video and voice calls, about 340 KB minified) loads when this person starts or joins a huddle:
// presence (who is on the slate) never needs it.
test("Daily loads with the first huddle, never with the page; presence and the huddle switch work without it", () => {
  for (const daily of ["@daily-co/daily-js", "@daily-co/daily-react"]) assert.ok(!packages.has(daily), `${daily} is in the first load`);
  assert.ok(own("imports/ui/components/CollaborationUsers.jsx"), "presence is in the first load");
  assert.ok(own("imports/ui/components/HuddleUp.jsx"), "the huddle switch is in the first load");
  for (const huddle of ["imports/ui/components/huddle/HuddleIsland.jsx", "imports/ui/components/huddle/CollaborationHuddle.jsx",
    "imports/ui/components/HuddleProperties.jsx", "imports/ui/components/VideoParticipant.jsx", "imports/ui/components/ai/AIAudioListener.jsx"]) {
    assert.ok(existsSync(join(app, huddle)), huddle + " exists");
    assert.ok(!own(huddle), huddle + " is in the first load");
  }
  // The island is what loads it, once, from presence.
  const presence = readFileSync(join(app, "imports/ui/components/CollaborationUsers.jsx"), "utf8");
  assert.match(presence, /import\(['"]\.\/huddle\/HuddleIsland['"]\)/);
});

// The presenter and the infographic compiler (with its icon and scene art) load when first used: a first slate
// neither presents nor holds an infographic (2026-12-06 first-load fix, about 120 KB gzip of the first load). An
// infographic is an ordinary slate (native slates): the canvas carries no listener for it, only the Facts and sources
// button, whose panel loads when first opened.
test("the presenter, the infographic compiler and the Facts and sources panel load when first used, never with the page", () => {
  for (const heavy of ["imports/ui/components/PresentSlate.jsx", "imports/ui/components/infographics/FactsPanel.jsx",
    "imports/ui/components/infographics/InfographicExportCard.jsx", "imports/api/common/infographics/compile.mjs",
    "imports/api/common/infographics/kit/icons.mjs", "imports/api/common/infographics/kit/scenes.mjs"]) {
    assert.ok(existsSync(join(app, heavy)), heavy + " exists");
    assert.ok(!own(heavy), heavy + " is in the first load");
  }
  for (const wrapper of ["imports/ui/components/LazyPresentSlate.jsx", "imports/ui/components/infographics/LazyFactsPanel.jsx", "imports/ui/components/infographics/factsModel.mjs",
    "imports/ui/components/infographics/LazyInfographicExportCard.jsx"]) assert.ok(own(wrapper), wrapper + " is what the page carries");
});

// Course and learn code loads when a course is in play (first load, 2026-12-06): the course bar (a slate opened from a
// course), a knowledge check's strip (a check being taken), the courses left part way on My Slates, and a followed
// deck, whose presenter carries the course player (livePresenter, course-journey). The canvas keeps only learn mode's
// small hook (useLearnMode) and the check-taking hook its boards share.
test("the course bar, a check's strip, courses left part way and a followed deck load when first shown", () => {
  for (const heavy of ["imports/ui/components/learn/LearnBar.jsx", "imports/ui/components/learn/CheckBar.jsx",
    "imports/ui/components/learn/ContinueCourses.jsx", "imports/api/common/learn/recall.mjs", "imports/api/common/learn/course-script.mjs",
    "imports/api/common/learn/course-journey.mjs", "imports/api/common/learn/my-courses.mjs", "imports/api/common/learn/course-model.mjs",
    "imports/api/common/learn/badge-standards.mjs", "imports/ui/components/learn/Round2Keys.jsx", "imports/ui/components/learn/CertificateToast.jsx",
    "imports/ui/components/presentations/FollowPresentation.jsx", "imports/ui/components/presentations/BasePresent.jsx",
    "imports/ui/components/presentations/livePresenter.mjs", "imports/ui/components/presentations/learnMode.mjs"]) {
    assert.ok(existsSync(join(app, heavy)), heavy + " exists")
    assert.ok(!own(heavy), heavy + " is in the first load")
  }
  assert.ok(own("imports/ui/components/learn/useLearnMode.js"), "the canvas reads learn mode")
  assert.ok(own("imports/api/client/learn.js") && own("imports/ui/components/projects/courseModel.mjs"), "learn mode reads the course from the server")
  assert.ok(own("imports/api/common/learn/minutes-text.mjs"), "library cards say a course's length")
  const canvas = readFileSync(join(app, "imports/ui/pages/Canvas.jsx"), "utf8")
  assert.match(canvas, /const LearnBar = React\.lazy\(\(\) => import\('\.\.\/components\/learn\/LearnBar'\)\)/)
  assert.match(canvas, /const CheckBar = React\.lazy\(\(\) => import\('\.\.\/components\/learn\/CheckBar'\)\)/)
  // drawn only when it shows something: LearnBar is null outside learn mode, CheckBar while no check is taken
  assert.match(canvas, /slate\.current && learnMode\.projectId && \(\s*<React\.Suspense fallback=\{null\}><LearnBar /)
  assert.match(canvas, /!learnMode\.place && checkTaking\?\.taking && \(\s*<React\.Suspense fallback=\{null\}><CheckBar /)
  assert.match(readFileSync(join(app, "imports/ui/components/learn/CheckBar.jsx"), "utf8"), /if \(!check\?\.taking\) return null/)
  assert.match(readFileSync(join(app, "imports/ui/components/learn/LearnBar.jsx"), "utf8"), /if \(!place\) return earned \?/)
})
