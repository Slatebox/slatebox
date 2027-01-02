// What a first visit downloads: the modules reachable from the browser's entry (client/main.jsx) by static
// imports, and on a slate the chunks fetched at start (client/canvas-prefetch.js). Heavy tools a first visit never opens load with import() when first used (perf/client-bundle),
// and this keeps them there: the JSON editor of the AI conversation editor, the template editor's Markdown
// editor, the uploader, and the pages a slate's first paint never shows. scripts/check-client-bundle.mjs
// measures the built bundle; this says why it stays small.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempDir } from "../packages/slatebox/test/temp-dir.mjs";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "../web/app");
const extensions = ["", ".js", ".jsx", ".mjs", ".ts", ".tsx", "/index.js", "/index.jsx"];
const file = (base) => extensions.map((ext) => base + ext).find((path) => existsSync(path) && statSync(path).isFile());

/** Every module statically reachable from `entry`: the app's own files, the packages they name, and each bare spec
 * as written (`slateboxjs` itself is the whole engine; `slateboxjs/boards/still` and the like are its small parts).
 * A stylesheet (`slateboxjs/dist/slateboxjs.css`) is no script, so it counts as neither. */
function reachable(entry) {
  const files = new Set();
  const packages = new Set();
  const specs = new Set();
  const queue = [entry];
  while (queue.length) {
    const at = queue.pop();
    if (files.has(at)) continue;
    files.add(at);
    const source = readFileSync(at, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    // Static imports and re-exports only: import('…') is what loads later.
    for (const [, spec] of source.matchAll(/^\s*(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
      // "/imports/…" is the app's own root (enterprise/ names the app's files that way)
      if (spec.startsWith(".") || spec.startsWith("/imports/")) {
        const found = file(spec.startsWith("/") ? join(app, spec) : join(dirname(at), spec));
        if (found && /\.(m?js|jsx|tsx?)$/.test(found)) queue.push(found);
      } else if (!spec.startsWith("meteor/") && !spec.startsWith("/") && !spec.endsWith(".css")) {
        specs.add(spec);
        packages.add(spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);
      }
    }
  }
  return { files, packages, specs };
}

// The shell: what every page loads first, the library and a course included.
const shell = reachable(join(app, "client/main.jsx"));
// A slate's first load: the shell, and the chunks fetched at start where a slate opens (client/canvas-prefetch.js: the
// start page's question, the canvas, its toolbar, a brief's slate; My Slates for someone signed in). What a slate's
// first paint never shows stays out of this whole set, as it stayed out of the one eager bundle before the canvas left it.
const slateLoad = [join(app, "imports/ui/pages/Canvas.jsx"), join(app, "imports/ui/components/CanvasToolbar.jsx"), join(app, "imports/ui/pages/NewCreativeSlate.jsx"),
  join(app, "imports/ui/pages/MySlates.jsx"), join(app, "imports/ui/pages/FirstSlate.jsx")].map(reachable).reduce((all, part) => ({
  files: new Set([...all.files, ...part.files]), packages: new Set([...all.packages, ...part.packages]), specs: new Set([...all.specs, ...part.specs]),
}), shell);
const { files, packages } = slateLoad;
const own = (path) => files.has(join(app, path));

// Public routes (2026-12-11, posture plan Wave 2 item 3): the library, a course, the course catalog and the sign-in page
// load the shell, never the canvas. The canvas, My Slates, the slate's toolbar, a slate made from a brief and the start
// page's question load with import(), and where a slate opens (/new, /canvas/<id>) they are fetched at start
// (client/canvas-prefetch.js). /new's question reads at once from the served page (server/first-load/new-shell.mjs).
test("the first load is the shell: neither the start page, the canvas, My Slates nor any of the engine", () => {
  for (const page of ["imports/ui/pages/GetStarted.jsx", "imports/ui/App.jsx", "imports/ui/Main.jsx", "imports/ui/SBRoutes.jsx"]) {
    assert.ok(shell.files.has(join(app, page)), page + " is in the first load");
  }
  for (const page of ["imports/ui/pages/Canvas.jsx", "imports/ui/pages/MySlates.jsx", "imports/ui/components/CanvasToolbar.jsx", "imports/ui/pages/NewCreativeSlate.jsx",
    "imports/ui/pages/FirstSlate.jsx", "imports/ui/pages/Login.jsx", "imports/ui/components/start/StartInterview.jsx",
    "imports/ui/components/AgentPresenceListener.jsx", "imports/api/common/native-diagram-brief.mjs", "imports/api/common/native-canvas-conversation.mjs"]) {
    assert.ok(existsSync(join(app, page)), page + " exists");
    assert.ok(!shell.files.has(join(app, page)), page + " is in the first load");
  }
  // no part of the engine at all, not even a small one: the stylesheet only
  assert.ok(!shell.packages.has("slateboxjs"), "slateboxjs is reached by a static import from client/main.jsx: " + [...shell.specs].filter((spec) => spec.startsWith("slateboxjs")).join(", "));
  assert.match(readFileSync(join(app, "client/main.jsx"), "utf8"), /^import 'slateboxjs\/dist\/slateboxjs\.css'$/m);
  for (const heavy of ["mermaid/", "presentations/presentationCompose", "presentations/presentationBake", "presentations/presentationStyles", "export-pptx", "slate/slatePdf", "diagram-export/"]) {
    const found = [...shell.files].find((path) => path.includes(heavy));
    assert.ok(!found, `${heavy} is in the first load (${found})`);
  }
});

// The list of slates kept on this device is in the shell (sign-out, the menu), and needs to tell and lay a change
// (save-diff.mjs). What only an open slate does with its saves comes with the canvas.
test("the first load has the slates kept on the device, and none of an open slate's saving", () => {
  for (const part of ["offline-slates.mjs", "save-diff.mjs"]) assert.ok(shell.files.has(join(app, "imports/api/common", part)), part + " is in the first load");
  for (const part of ["common/slate-save-patch.mjs", "common/own-words.mjs", "common/restored-notes.mjs", "common/last-said.mjs", "client/saveSlateLite.js", "client/offlineCanvas.js"]) {
    assert.ok(existsSync(join(app, "imports/api", part)), part + " exists");
    assert.ok(!shell.files.has(join(app, "imports/api", part)), part + " is in the first load");
  }
});

// /new's account entry for a member (components/start/StartAccountMenu.jsx, r5 walk): never in /new's first load nor
// in the start page's own chunk; FirstSlate loads it with import() once the page draws.
test("the start page's account entry loads with import(), never with /new's first bytes", () => {
  const entry = join(app, "imports/ui/components/start/StartAccountMenu.jsx")
  assert.ok(existsSync(entry))
  assert.ok(!files.has(entry), "StartAccountMenu.jsx is reached by a static import from a slate's first load")
  assert.ok(!files.has(join(app, "imports/api/common/start-account.mjs")))
});

/** Every file of ours the browser may load, first or later. */
const browserFiles = () => {
  const found = [join(app, "client"), join(app, "imports"), resolve(app, "../../enterprise/client")].flatMap((folder) => readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(m?js|jsx|ts)$/.test(entry.name)).map((entry) => join(entry.parentPath, entry.name)));
  assert.ok(found.length > 500);
  return found;
};

// The bundler keeps every file a module names, so one `import { Box } from '@mui/material'` in the shell carries all of
// Material UI (sliders, ratings, speed dials, pagination...): the shell names each component by its own path.
test("the shell imports each Material UI component and icon by its own path, never the whole library", () => {
  const whole = [...shell.files].filter((path) => /from ['"]@mui\/(material|icons-material)['"]/.test(readFileSync(path, "utf8")));
  assert.deepEqual(whole.map((path) => path.slice(app.length + 1)), [], "these shell files import the whole of @mui/material or @mui/icons-material");
});

// The later pages too (2026-12-25): 51 of them named the library whole, so opening a slate ran 170 of its modules (200 KB)
// that nothing on the slate draws, and the first load held 64 it shares with none of its own.
test("no page or part imports the whole of Material UI, first or later", () => {
  const whole = browserFiles().filter((path) => /(from|import)\s*\(?\s*['"]@mui\/(material|icons-material)['"]/.test(readFileSync(path, "utf8")));
  assert.deepEqual(whole.map((path) => path.slice(app.length + 1)), [], "import each component from @mui/material/<Name>, useTheme and keyframes from @mui/material/styles");
});

test("the canvas, My Slates, the toolbar and a brief's slate load with import(), fetched at start where a slate opens", () => {
  const routes = readFileSync(join(app, "imports/ui/SBRoutes.jsx"), "utf8");
  assert.match(routes, /^const MySlates = lazy\(\(\) => import\('\.\/pages\/MySlates'\)\)$/m);
  // the canvas runs in slices once fetched (sliced-import-meteor.js), its literal import() beside it
  assert.match(routes, /^const Canvas = lazy\(\(\) => withStudio\(\(\) => slicedImport\(module, '\.\/pages\/Canvas', \(\) => import\('\.\/pages\/Canvas'\)\)\)\)$/m);
  assert.doesNotMatch(routes, /^import (MySlates|Canvas) from/m);
  const main = readFileSync(join(app, "imports/ui/Main.jsx"), "utf8");
  assert.match(main, /^const CanvasToolbarChunk = lazy\(\(\) => import\('\.\/components\/CanvasToolbar'\)\)$/m);
  assert.match(main, /^const CanvasToolbar = \(props\) => <Suspense fallback=\{null\}><CanvasToolbarChunk \{\.\.\.props\} \/><\/Suspense>$/m);
  const entry = readFileSync(join(app, "client/main.jsx"), "utf8");
  assert.match(entry, /^const NewCreativeSlate = lazy\(\(\) => import\('\.\.\/imports\/ui\/pages\/NewCreativeSlate'\)\)$/m);
  assert.match(entry, /^const FirstSlate = lazy\(\(\) => import\('\.\.\/imports\/ui\/pages\/FirstSlate'\)\)$/m);
  assert.match(entry, /^const Login = lazy\(\(\) => slicedImport\(module, '\.\.\/imports\/ui\/pages\/Login', \(\) => import\('\.\.\/imports\/ui\/pages\/Login'\)\)\)$/m);
  // routes are drawn inside a Suspense boundary (the page waits under the boot splash, which hides once something draws:
  // RouteLoading draws nothing until its limit, scripts/guest-start.test.mjs)
  assert.match(entry, /<Suspense fallback=\{<RouteLoading \/>\}>\s*<Routes>/);
  assert.match(routes, /<Suspense fallback=\{<RouteLoading \/>\}>\s*<Routes>/);
  const prefetch = readFileSync(join(app, "client/canvas-prefetch.js"), "utf8");
  for (const id of ["../imports/ui/pages/FirstSlate", "../imports/ui/pages/Canvas", "../imports/ui/components/CanvasToolbar", "../imports/ui/pages/NewCreativeSlate", "../imports/ui/pages/MySlates",
    "../imports/ui/pages/Login", "../imports/ui/pages/SignUp", "../imports/ui/common/Register"]) {
    assert.ok(prefetch.includes(`'${id}': () => import('${id}')`), id + " is prefetched by name");
  }
});

// Public weight (2026-12-13, posture-1213 W1-6): payment, the account menu and the registration sheet are for someone
// with a session or someone who opens them, never for a visitor reading the library, a course or the start page.
// The pay sheet's host is its own chunk (App.jsx mounts it for a session, or once a surface that opens the sheet has
// loaded its module), the account menu draws only for a session (Main.jsx), and Register loads the first time
// something opens it (MainPaper.jsx). The one billing file left in the shell is pay-url.mjs: the router's pure address
// helpers (/business, /profile?buy=), no imports of its own.
test("the shell reaches no payment code, no account menu and no registration sheet", () => {
  const billing = [...shell.files].filter((path) => path.includes("/imports/ui/components/billing/")).map((path) => path.slice(app.length + 1));
  assert.deepEqual(billing, ["imports/ui/components/billing/pay/pay-url.mjs"], "billing files in the first load");
  assert.doesNotMatch(readFileSync(join(app, "imports/ui/components/billing/pay/pay-url.mjs"), "utf8"), /^\s*(import|export)\s[^\n]*\sfrom\s/m, "pay-url.mjs imports nothing");
  for (const page of ["imports/ui/common/Register.jsx", "imports/ui/components/AccountMenu.jsx", "imports/ui/components/billing/pay/PaySheetHost.jsx",
    "imports/ui/components/billing/pay/sheet-machine.mjs", "imports/ui/passkeys/passkeys.js", "imports/ui/components/teams/security/BusinessGate.jsx"]) {
    assert.ok(existsSync(join(app, page)), page + " exists");
    assert.ok(!shell.files.has(join(app, page)), page + " is in the first load");
  }
  assert.ok(!shell.packages.has("@simplewebauthn/browser"), "passkeys' browser library is in the first load");
  // each loads with import(), and only when wanted
  const appJsx = readFileSync(join(app, "imports/ui/App.jsx"), "utf8");
  assert.match(appJsx, /^const PaySheetHost = lazy\(\(\) => import\('\.\/components\/billing\/pay\/PaySheetHost'\)\)$/m);
  assert.match(appJsx, /if \(!someone && !wanted && !linked\.current\) return null/);
  // a pay link or an agent's offer link (/signup?offer=agent-limit.sign-up, opened signed out) mounts the host too: it
  // keeps the offer for after sign-up, so the click is counted (report-prompt.js useOfferLinkReport)
  const payLink = new RegExp(/^const PAY_LINK = \/(.+)\/$/m.exec(appJsx)?.[1] || "^$");
  for (const search of ["?offer=agent-limit.sign-up", "?tab=credits&pay=pro", "?pro=cs_test_1", "?ref=hn&offer=agent-limit.pro"]) assert.ok(payLink.test(search), search);
  for (const search of ["", "?ref=hn", "?utm_source=x", "?probe=1"]) assert.ok(!payLink.test(search), search);
  assert.doesNotMatch(appJsx, /^import PaySheetHost/m);
  const main = readFileSync(join(app, "imports/ui/Main.jsx"), "utf8");
  assert.match(main, /^const AccountMenuChunk = lazy\(\(\) => import\('\.\/components\/AccountMenu'\)\)$/m);
  assert.match(main, /<AccountMenu user=\{loadedUser\} sheet=\{narrow\} \/>/);
  assert.doesNotMatch(main, /^import AccountMenu/m);
  // the bell and the team's name in the header, for someone signed in: the same way, with their space kept (2026-12-24)
  for (const page of ["imports/ui/components/MessagesMenu.jsx", "imports/ui/components/teams/TeamSwitcher.jsx"]) {
    assert.ok(existsSync(join(app, page)), page + " exists");
    assert.ok(!shell.files.has(join(app, page)), page + " is in the first load");
  }
  assert.match(main, /\{signedIn && <MessagesMenu \/>\}/);
  // a slate's bar is the same: a guest, who has no notifications, never fetches the bell's list
  const bar = readFileSync(join(app, "imports/ui/components/CanvasToolbar.jsx"), "utf8");
  assert.doesNotMatch(bar, /^import .*'\.\/MessagesMenu'/m);
  assert.match(bar, /\{!narrow && user && !guest && <MessagesMenu \/>\}/);
  // the Help and support row is there at once; what it opens is fetched when it is pointed at or pressed
  assert.ok(shell.files.has(join(app, "imports/ui/components/HelpMenu.jsx")) && !shell.files.has(join(app, "imports/ui/components/HelpMenuList.jsx")) && !shell.files.has(join(app, "imports/ui/common/supportLinks.mjs")), "the help menu's list is in the first load");
  const help = readFileSync(join(app, "imports/ui/components/HelpMenu.jsx"), "utf8");
  assert.match(help, /const loadList = \(\) => import\('\.\/HelpMenuList'\)/);
  assert.match(help, /onClick=\{open\} onPointerEnter=\{soon\} onFocus=\{soon\}/);
  assert.match(main, /\{orgName && mdmq && <HeaderTeamSwitcher name=\{orgName\}/);
  assert.match(main, /<Suspense fallback=\{<Typography noWrap sx=\{props\.sx\}>\{props\.name\}<\/Typography>\}><HeaderTeamSwitcherChunk/, "the team's name reads at once");
  const paper = readFileSync(join(app, "imports/ui/components/MainPaper.jsx"), "utf8");
  assert.match(paper, /^const Register = lazy\(\(\) => slicedImport\(module, '\.\.\/common\/Register', \(\) => import\('\.\.\/common\/Register'\)\)\)$/m);
  assert.match(paper, /const \[registration, setRegistration\] = useAtom\(registrationDetails\)\n\s+if \(registration\?\.registrationOpen\) registering\.current = true/);
  assert.match(paper, /\{registering\.current && \(\s*<Suspense fallback=\{null\}>\s*<Register user=\{loadedUser\} again=\{Boolean\(registration\?\.registrationOpen\)\}/);
  // whatever loads the host's module mounts the host, so an open() from /pro or a refusal always has a sheet to draw
  assert.match(readFileSync(join(app, "imports/ui/components/billing/pay/PaySheetHost.jsx"), "utf8"), /^wantPayHost\(\)$/m);
  // the header's Save your work needs only the hook, in its own small module
  assert.match(main, /^import \{ useSaveYourWork \} from '\.\/components\/saveYourWork'$/m);
  assert.match(readFileSync(join(app, "imports/ui/components/AccountMenu.jsx"), "utf8"), /^export \{ useSaveYourWork \}$/m);
});

// "This page isn't here" is for an unknown address, yet it and the page frame it stands in were in every first load
// (2026-12-25). It loads as every page does (React's lazy inside the routes' Suspense): the splash or the page before it
// stays until it draws, and when it can't be fetched the page says so with Reload (scripts/page-stopped.test.mjs).
test("the page for an unknown address loads when it is shown", () => {
  for (const path of ["imports/ui/pages/NotFound.jsx", "imports/ui/common/AppPage.jsx"]) {
    assert.ok(existsSync(join(app, path)), path + " exists");
    assert.ok(!shell.files.has(join(app, path)), path + " is in the first load");
  }
  assert.match(readFileSync(join(app, "imports/ui/SBRoutes.jsx"), "utf8"), /^const NotFound = lazy\(\(\) => import\('\.\/pages\/NotFound'\)\)$/m);
});

// Words nothing in the first load says (2026-12-24): each of these modules was there whole for one or two names, so the
// names moved to a small module of their own, which the old one exports too.
test("the first load reads the small modules, not the pages' words beside them", () => {
  for (const [words, own] of [
    ["imports/api/common/ai-words.mjs", null], // the tones and lengths of the older agent settings, out of constants.js
    ["imports/api/common/server-admin.mjs", "imports/api/common/server-admin-rules.mjs"],
    ["imports/api/common/selfhost-upgrade.mjs", "imports/api/common/selfhost-offer.mjs"],
    ["imports/api/education/methods.mjs", "imports/api/education/method-names.mjs"],
    ["imports/api/common/classroom.mjs", "imports/api/common/student-account.mjs"],
    ["imports/ui/common/phoneView.mjs", "imports/ui/common/phone-view-shell.mjs"],
    ["imports/api/common/workshop-notice.mjs", "imports/api/common/heard-marks.mjs"], // sign-out clears the marks, no more
    ["imports/api/common/utils.js", null], // one pause of AuthManager's
    ["imports/api/common/keep-lines.mjs", "imports/api/common/load-guard.mjs"], // the canvas hands the rule in (scripts/keep-lines.test.mjs)
    // (2026-12-27) every page had these from its first byte on: how a link's address is read, and the server's rules for the
    // studio's parts, of which a page asks one word. outside-apps.mjs stays: it says which controls a student sees
    ["imports/api/common/web-link.mjs", null],
    // (2026-12-30) whose account a provider's sign-in opens, and how a provider is set up: the server's alone
    ["imports/api/common/social-signin.mjs", "imports/api/common/social-signin-page.mjs"],
    ["imports/api/common/design/parts.mjs", "imports/api/common/design/flag.mjs"],
    ["imports/ui/pages/shellHandover.mjs", "imports/ui/pages/shellLeave.mjs"], ["imports/ui/common/accountCopy.mjs", "imports/ui/common/signed-in-before.mjs"],
    ["imports/api/common/readable-slate.mjs", null], ["imports/api/common/readable-color.mjs", null], ["imports/api/common/svg-values.mjs", null],
  ]) {
    assert.ok(existsSync(join(app, words)), words + " exists");
    assert.ok(!shell.files.has(join(app, words)), words + " is in the first load");
    if (own) assert.ok(shell.files.has(join(app, own)), own + " is in the first load");
  }
});

// The buttons come with the pages and dialogs that show them (2026-12-30); what hears how a sign-in ended is in every page's
// first load, as a provider sends people back to any of them (scripts/social-signin-return-render.test.mjs).
test("the first load hears how a sign-in with Google, GitHub or Microsoft ended, and holds none of its buttons", () => {
  for (const part of ["imports/ui/social/SocialSignInReturn.jsx", "imports/api/client/social-signin.js", "imports/api/client/microsoft-signin.js"]) assert.ok(shell.files.has(join(app, part)), part + " is in the first load");
  for (const part of ["imports/ui/social/SocialSignIn.jsx", "imports/ui/social/school-hint.mjs"]) {
    assert.ok(existsSync(join(app, part)), part + " exists");
    assert.ok(!shell.files.has(join(app, part)), part + " is in the first load");
  }
  assert.ok(!shell.specs.has("@mui/material/Link"), "the first load draws a link of Material UI's again");
  for (const page of ["imports/ui/pages/Login.jsx", "imports/ui/common/Register.jsx", "imports/ui/components/AccountMenu.jsx", "imports/ui/pages/OAuthConsent.jsx"]) {
    assert.ok(reachable(join(app, page)).files.has(join(app, "imports/ui/social/SocialSignIn.jsx")), page + " brings the buttons with it, by a static import");
  }
});

// Not in a later page either: the rules a server keeps for itself about a provider's sign-in never go to a browser.
test("no page names the server's rules for a provider's sign-in, only what a page needs of them", () => {
  assert.doesNotMatch(readFileSync(join(app, "imports/api/common/microsoft-signin.mjs"), "utf8"), /id_token|client_secret|Buffer/, "how Microsoft's answer is read is the server's (social-signin/microsoft-token.mjs)");
  const naming = browserFiles().filter((path) => /['"][^'"]*\/social-signin\.mjs['"]/.test(readFileSync(path, "utf8")));
  assert.deepEqual(naming.map((path) => path.slice(app.length + 1)), [], "these take the server's file; social-signin-page.mjs has what a page needs");
});

// The app speaks one language, and the forty fixed words of four later pages came through a translation package in every
// page's first load (5 KB gzip), with a script of its own and a call to the server at each start (2026-12-25).
test("no translation package: the fixed words of the slate lists, the shape picker, your account and Team settings come with those pages", () => {
  for (const list of [".meteor/packages", ".meteor/versions"]) assert.doesNotMatch(readFileSync(join(app, list), "utf8"), /i18n/, list);
  for (const path of shell.files) assert.doesNotMatch(readFileSync(path, "utf8"), /^\s*import [^\n]*(universe:i18n|\.i18n\.json)/m, path.slice(app.length + 1));
  const words = join(app, "imports/ui/common/page-words.mjs");
  assert.ok(!shell.files.has(words), "page-words.mjs is in the first load");
  for (const page of ["imports/ui/components/DisplaySlates.jsx", "imports/ui/components/node/NodeShape.jsx", "imports/ui/pages/Profile.jsx", "imports/ui/pages/TeamSettings.jsx"]) {
    assert.ok(reachable(join(app, page)).files.has(words), page + " brings its words with it, by a static import");
  }
});

// Every page's first load lists what each later module imports. pdf-lib's 176 small files (its fonts' and pako's with them) were
// 2.5 KB gzip of that list for a download few make (2026-12-25): the browser takes it as the one file it ships built.
test("a PDF's library comes as one file, never as its list of small ones", () => {
  const naming = browserFiles().filter((path) => /['"](pdf-lib|pako|@pdf-lib\/[^'"]+)['"]/.test(readFileSync(path, "utf8")));
  assert.deepEqual(naming.map((path) => path.slice(app.length + 1)), [], "these name the library's small files");
  assert.match(readFileSync(join(app, "imports/api/common/export-pdf.mjs"), "utf8"), /await import\('pdf-lib\/dist\/pdf-lib\.min\.js'\)/);
});

// Each public page's own chunk, as its route loads it: none reaches the whole engine, the canvas or Mermaid. (A
// library card's still picture uses the engine's small parts, slateboxjs/boards/still and slateboxjs/workshops/model.)
test("the library, an item's page, the course catalog and Sign in reach no engine, canvas or Mermaid", () => {
  for (const page of ["imports/ui/pages/Library.jsx", "imports/ui/pages/LibraryItem.jsx", "imports/ui/pages/Courses.jsx", "imports/ui/pages/LibraryPlay.jsx",
    "imports/ui/pages/Login.jsx", "imports/ui/pages/SignUp.jsx"]) {
    const route = reachable(join(app, page));
    assert.ok(!route.specs.has("slateboxjs"), page + " reaches the whole engine (slateboxjs) by a static import");
    for (const heavy of ["imports/ui/pages/Canvas.jsx", "imports/ui/components/CanvasToolbar.jsx", "/mermaid/", "presentations/presentationCompose", "export-pptx"]) {
      const found = [...route.files].find((path) => path.includes(heavy));
      assert.ok(!found, `${page} reaches ${heavy} (${found})`);
    }
  }
});

// The enterprise chunk loads right after start where it runs (Slatebox Cloud), on a library page too
// (client/enterprise.js): what draws a slate inside it loads when first shown.
test("the enterprise chunk reaches no engine, canvas or Mermaid: its slate pictures and the agents' listener load when shown", () => {
  const enterprise = resolve(app, "../../enterprise/client/index.jsx");
  assert.ok(existsSync(enterprise));
  const chunk = reachable(enterprise);
  assert.ok(!chunk.specs.has("slateboxjs"), "the enterprise chunk reaches the whole engine (slateboxjs) by a static import");
  for (const heavy of ["imports/ui/pages/Canvas.jsx", "imports/ui/components/AgentPresenceListener.jsx", "imports/ui/components/SnapSlate.jsx", "slate/slatePdf", "/mermaid/"]) {
    const found = [...chunk.files].find((path) => path.includes(heavy));
    assert.ok(!found, `the enterprise chunk reaches ${heavy} (${found})`);
  }
});

// Inside the canvas's own chunk: Export (PDF, PowerPoint, diagram files) and the slate style's presentation composer
// load when first opened (speed audit P2-7), never with a slate.
test("the canvas's chunk leaves Export and the presentation composer until they are opened", () => {
  const canvas = reachable(join(app, "imports/ui/pages/Canvas.jsx"));
  assert.ok(canvas.specs.has("slateboxjs"), "the canvas draws with the engine");
  for (const heavy of ["imports/ui/components/slate/SlateExport.jsx", "imports/ui/components/slate/SlateOutline.jsx", "imports/api/common/slate-reading.mjs", "imports/ui/common/noteLeads.mjs", "slate/slatePdf", "export-pptx", "presentations/presentationCompose", "presentations/presentationBake", "imports/ui/components/slate/SlateStyle.jsx"]) {
    const found = [...canvas.files].find((path) => path.includes(heavy));
    assert.ok(!found, `the canvas's chunk reaches ${heavy} (${found})`);
  }
  assert.match(readFileSync(join(app, "imports/ui/components/slate/SlateOutputDialog.jsx"), "utf8"), /const SlateExport = lazy\(\(\) => import\('\.\/SlateExport'\)\)/);
  assert.match(readFileSync(join(app, "imports/ui/components/SlateDrawer.jsx"), "utf8"), /const SlateStyle = lazy\(\(\) => import\('\.\/slate\/SlateStyle'\)\)/);
  assert.match(readFileSync(join(app, "imports/ui/components/SlateDrawer.jsx"), "utf8"), /const SlateOutline = lazy\(\(\) => import\('\.\/slate\/SlateOutline'\)\)/);
  assert.match(readFileSync(join(app, "imports/ui/components/slate/placeDraw.js"), "utf8"), /const pdfMaker = \(\) => import\('\.\/slatePdf'\)/);
});

// Canvas lazy panels (2026-12-15, common/later-parts.mjs): the comments drawer (react-mentions with it) and the presence
// corner (who's here, the agents' listener, Agent tasks) left the canvas page's chunk. Presence is its own chunk, fetched
// with the canvas (first-load.mjs SLATE_CHUNKS); the drawer is fetched when idle after the slate is drawn, or when a
// thread is first opened.
test("the canvas's chunk leaves the comments drawer and the presence corner to their own chunks", () => {
  const canvas = reachable(join(app, "imports/ui/pages/Canvas.jsx"));
  for (const later of ["imports/ui/components/CommentDrawer.jsx", "imports/ui/components/presence/CornerPresence.jsx",
    "imports/ui/components/AgentPresenceListener.jsx", "imports/ui/components/AgentTasksPanel.jsx", "imports/ui/components/presence/AgentsMenu.jsx"]) {
    assert.ok(existsSync(join(app, later)), later + " exists");
    assert.ok(!canvas.files.has(join(app, later)), `the canvas's chunk reaches ${later}`);
  }
  assert.ok(!canvas.packages.has("react-mentions"), "the canvas's chunk reaches react-mentions (the comments drawer's)");
  const source = readFileSync(join(app, "imports/ui/pages/Canvas.jsx"), "utf8");
  assert.match(source, /const loadPresence = loadOnce\(\(\) => slicedImport\(module, '\.\.\/components\/presence\/CanvasPresence', \(\) => import\('\.\.\/components\/presence\/CanvasPresence'\)\)\)/);
  assert.match(source, /const loadComments = loadOnce\(\(\) => import\('\.\.\/components\/CommentDrawer'\)\)/);
});

// 3D (solids/flag.mjs, off by default): the canvas page holds the import of its switch and no more. The switch fetches the
// view (three), the engine's worker and the cards when a person first asks for 3D.
test("the canvas's chunk leaves Ask Slatebox's panel, its voice and its mentions to the conversation's own chunk", () => {
  const canvas = reachable(join(app, "imports/ui/pages/Canvas.jsx"));
  for (const late of ["ConversationPanel.jsx", "AskAfterSignIn.jsx", "NativeCanvasConversation.jsx", "MentionList.jsx"])
    assert.deepEqual([...canvas.files].filter((path) => path.endsWith("/" + late)), [], `${late} is reached by a static import from Canvas.jsx`);
  assert.ok(reachable(join(app, "imports/ui/components/AskAfterSignIn.jsx")).files.has(join(app, "imports/ui/components/ConversationPanel.jsx")), "the check follows it");
});

test("the canvas's chunk leaves 3D to its own chunks, and its switch leaves the view until it is opened", () => {
  const canvas = reachable(join(app, "imports/ui/pages/Canvas.jsx")), button = reachable(join(app, "imports/ui/components/solid/SolidButton.jsx"));
  for (const later of ["SolidStage.jsx", "SolidCard.jsx", "SolidCheck.jsx", "SolidSize.jsx", "SolidExport.jsx", "SolidPicture.jsx", "SolidNotePanel.jsx", "solidSession.mjs", "here.mjs"]) {
    const path = join(app, "imports/ui/components/solid", later);
    assert.ok(existsSync(path), later + " exists");
    assert.ok(!canvas.files.has(path), `the canvas's chunk reaches ${later}`);
    assert.ok(!button.files.has(path), `the 3D switch reaches ${later}`);
  }
  for (const [what, found] of [["the canvas", canvas], ["the 3D switch", button]]) {
    assert.ok(!found.files.has(join(app, "imports/api/client/solidEngine.mjs")), what + " reaches the 3D engine");
    assert.ok(![...found.specs].some((spec) => spec.startsWith("slateboxjs/solid")), what + " reaches slateboxjs/solid");
  }
  assert.ok(!canvas.files.has(join(app, "imports/ui/components/solid/SolidButton.jsx")), "the canvas's chunk holds the switch");
});

// A flat talk, a published one and a follower never fetch the editor of scenes (docs/3d.md).
test("the presenter leaves the editor of scenes, its styles and the color picker until it is opened", () => {
  const P = "imports/ui/components/presentations/", presenter = reachable(join(app, "imports/ui/components/PresentSlate.jsx")), guest = reachable(join(app, "imports/ui/pages/Present.jsx"));
  for (const later of ["SceneEditor.jsx", "SceneDials.jsx", "sceneThumbs.mjs", "sceneHands.mjs"]) {
    assert.ok(existsSync(join(app, P + later)), later + " exists");
    for (const [what, found] of [["the presenter", presenter], ["a published presentation", guest]]) assert.ok(!found.files.has(join(app, P + later)), `${what} reaches ${later}`);
  }
  assert.ok(!guest.files.has(join(app, P + "useSceneEdits.jsx")), "a published presentation reaches what saves scenes");
  assert.match(readFileSync(join(app, "imports/ui/components/PresentSlate.jsx"), "utf8"), /const SceneEditor = .*import\('\.\/presentations\/SceneEditor'\)/);
  assert.ok(!/scenes\.css/.test(readFileSync(join(app, "client/main.jsx"), "utf8")));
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
  for (const wrapper of ["imports/ui/components/LazyPresentSlate.jsx", "imports/ui/components/infographics/LazyFactsPanel.jsx", "imports/ui/components/infographics/factsModel.mjs"]) {
    assert.ok(own(wrapper), wrapper + " is what the page carries");
  }
  // the Export dialog itself loads when first opened (SlateOutputDialog), and carries the card's small wrapper only
  const exportDialog = reachable(join(app, "imports/ui/components/slate/SlateExport.jsx")).files;
  assert.ok(exportDialog.has(join(app, "imports/ui/components/infographics/LazyInfographicExportCard.jsx")), "the Export dialog carries the card's wrapper");
  assert.ok(!exportDialog.has(join(app, "imports/ui/components/infographics/InfographicExportCard.jsx")), "the Export dialog carries the card itself");
});

// Course and learn code loads when a course is in play (first load, 2026-12-06): the course bar (a slate opened from a
// course), a knowledge check's strip (a check being taken), the courses left part way on My Slates, and a followed
// deck, whose presenter carries the course player (livePresenter, course-journey). The canvas keeps only learn mode's
// small hook (useLearnMode) and the check-taking hook its boards share.
test("the course bar, a check's strip, courses left part way and a followed deck load when first shown", () => {
  for (const heavy of ["imports/ui/components/learn/LearnBar.jsx", "imports/ui/components/learn/CheckBar.jsx", "imports/ui/components/learn/CheckStrip.jsx",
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
  // (library cards say a course's length with the small minutes-text, never the course model: the gallery's words load
  // with the library since r9 /new TBT, so this is read from them)
  assert.ok(reachable(join(app, "imports/ui/components/library/gallery/galleryCopy.mjs")).files.has(join(app, "imports/api/common/learn/minutes-text.mjs")), "library cards say a course's length")
  const canvas = readFileSync(join(app, "imports/ui/pages/Canvas.jsx"), "utf8")
  assert.match(canvas, /const LearnBar = lazy\(\(\) => import\('\.\.\/components\/learn\/LearnBar'\)\)/)
  assert.match(canvas, /const CheckStrip = lazy\(\(\) => import\('\.\.\/components\/learn\/CheckStrip'\)\)/)
  // drawn only when it shows something: LearnBar is null outside learn mode, CheckBar while no check is taken
  assert.match(canvas, /slate\.current && learnMode\.projectId && \(\s*<React\.Suspense fallback=\{null\}><LearnBar /)
  assert.match(canvas, /!learnMode\.place && checksTaken\.length > 0 && \(\s*<React\.Suspense fallback=\{null\}><CheckStrip /)
  assert.match(readFileSync(join(app, "imports/ui/components/learn/CheckBar.jsx"), "utf8"), /if \(!check\?\.taking\) return null/)
  assert.match(readFileSync(join(app, "imports/ui/components/learn/LearnBar.jsx"), "utf8"), /if \(!place\) return earned \?/)
})

// The ship's bundle gate runs check-client-bundle.mjs on web.browser copied out of the ship's own image, where the
// packed engine's entries are .mjs (dist/boards.mjs, dist/workshop-rules.mjs). wave3-1211: a check for .cjs alone said
// "No slateboxjs/boards module" though both were there, dynamic. A built folder of that shape passes the board checks.
test("check-client-bundle finds the packed engine's .mjs boards and rules among the dynamic modules", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { execFileSync } = await import("node:child_process");
  const out = tempDir("client-bundle-shape-");
  const browser = join(out, "bundle/programs/web.browser");
  const put = (path, body) => { mkdirSync(dirname(join(browser, path)), { recursive: true }); writeFileSync(join(browser, path), body); };
  put("app.js", "console.log('shell')\n");
  for (const name of ["imports/ui/pages/Canvas.jsx", "imports/ui/pages/MySlates.jsx", "imports/ui/components/CanvasToolbar.jsx", "imports/ui/pages/FirstSlate.jsx", "node_modules/slateboxjs/dist/slateboxjs.mjs"])
    put(join("dynamic", name), "export default 1\n");
  put("dynamic/node_modules/slateboxjs/dist/boards.mjs", "export const kits = 'boards'\n");
  put("dynamic/node_modules/slateboxjs/dist/workshop-rules.mjs", "export const rules = 'rules'\n");
  let said = "";
  try { said = execFileSync(process.execPath, [join(app, "../../scripts/check-client-bundle.mjs"), "--out", out], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); }
  catch (error) { said = String(error.stdout ?? "") + String(error.stderr ?? ""); }
  assert.doesNotMatch(said, /No slateboxjs\/boards module/);
  assert.doesNotMatch(said, /No slateboxjs\/workshops\/rules module/);
  assert.doesNotMatch(said, /In the eager bundle, so every public page downloads it/);
});

// /new TBT (r9, 2026-12-14): the main bundle's evaluation was /new's longest task. What draws nothing at first, or only
// when asked, left the first load: Send feedback (until it is opened), the growth beacon and the funnel's rules, the
// self-host Move to Cloud parts, the gallery's words (the routes need only /infographics' path), the builder's words
// (main.jsx needs only #build's reading) and the agent pass-through. The landing the beacon reports is still read in
// the first load, before the router can change the address.
test("the first load carries no feedback form, growth funnel, self-host move, gallery or builder words, nor the agent pass-through", () => {
  for (const path of ["imports/ui/components/feedback/FeedbackDialog.jsx", "imports/ui/components/feedback/capture.mjs", "imports/ui/components/GrowthBeacon.jsx",
    "imports/api/common/growth.mjs", "imports/ui/components/selfhost/MoveToCloudButton.jsx", "imports/ui/components/selfhost/ReasonsSheetHost.jsx",
    "imports/ui/components/selfhost/MovedBanner.jsx", "imports/ui/components/selfhost/useSelfhostStatus.js", "imports/ui/components/library/gallery/galleryCopy.mjs",
    "imports/ui/components/library/build/buildTurns.mjs", "imports/ui/pages/AIPassthrough.jsx", "imports/ui/components/ai/Unicorn.jsx"]) {
    assert.ok(existsSync(join(app, path)), path + " exists");
    assert.ok(!shell.files.has(join(app, path)), path + " is in the first load");
  }
  // what stayed: the landing (read before the router moves), whether growth runs, /infographics' path, #build's reading
  for (const path of ["imports/api/client/landing.mjs", "imports/api/common/growth-on.mjs", "imports/ui/components/library/gallery/infographics-path.mjs",
    "imports/ui/components/library/build/build-hash.mjs"]) assert.ok(shell.files.has(join(app, path)), path + " is in the first load");
  const main = readFileSync(join(app, "client/main.jsx"), "utf8");
  assert.match(main, /^import '\.\.\/imports\/api\/client\/landing\.mjs'$/m, "the landing is read in the first load");
  assert.match(readFileSync(join(app, "imports/ui/components/GrowthBeacon.jsx"), "utf8"), /const initial = LANDING/);
});

// Eager headroom (perf/app-eager-headroom-1217): v2.58.0 left 588 B brotli under the bundle gate. What no first paint of
// /, /new, /library or a slate shows left the first load: the start page's jobs and plans (first-slate.mjs with
// start-kind.mjs; the first load reads only the stored answer, first-slate-stored.mjs), a #brief's reading (brief-talk.mjs,
// NewCreativeSlate's chunk), the LMS launch pages, the confirm dialog (it made its own React root at start) and the
// video guides dialog (nothing opens it today; it asked the server for a guide on every move).
test("the first load carries no start-page plans, LMS pages, confirm dialog or video guides; each loads when used", async () => {
  for (const path of ["imports/api/common/first-slate.mjs", "imports/api/common/start-kind.mjs", "imports/api/common/brief-talk.mjs", "imports/ui/lti/lti.jsx",
    "imports/ui/common/confirm/index.js", "imports/ui/common/confirm/Confirm.jsx", "imports/ui/common/VideoHelpGuides.jsx"]) {
    assert.ok(existsSync(join(app, path)), path + " exists");
    assert.ok(!shell.files.has(join(app, path)), path + " is in the first load");
  }
  // what stayed: the stored answer's reading, the /new routing, and the shell's single sign-on gate
  for (const path of ["imports/api/common/first-slate-stored.mjs", "imports/api/common/first-slate-route.mjs", "imports/ui/sso/sso.jsx"]) {
    assert.ok(shell.files.has(join(app, path)), path + " is in the first load");
  }
  // the start page and the server read the same key, limit and test as the first load
  const stored = await import("../web/app/imports/api/common/first-slate-stored.mjs");
  const firstSlate = await import("../web/app/imports/api/common/first-slate.mjs");
  assert.equal(firstSlate.STORAGE_KEY, stored.STORAGE_KEY);
  assert.equal(firstSlate.FIRST_TEXT_LIMIT, stored.FIRST_TEXT_LIMIT);
  assert.equal(firstSlate.hasStarted, stored.hasStarted);
  assert.equal(stored.STORAGE_KEY, "slatebox.start");
  assert.equal(stored.hasStarted(null, JSON.stringify({ v: 1 })), true);
  assert.equal(stored.hasStarted(null, "nope"), false);
  assert.equal(stored.hasStarted({ job: "plan" }, null), true);
  const read = (path) => readFileSync(join(app, path), "utf8");
  // each loads where it is used
  const main = read("client/main.jsx");
  assert.match(main, /import\('\.\.\/imports\/ui\/lti\/lti'\)/, "the LMS pages load with their routes");
  for (const page of ["LtiDone", "LtiPick", "LtiClass"]) assert.match(main, new RegExp(`const ${page} = ltiPage\\('${page}'\\)`));
  assert.match(read("imports/ui/pages/NewCreativeSlate.jsx"), /import \{ briefTalkWords \} from '\.\.\/\.\.\/api\/common\/brief-talk\.mjs'/);
  assert.match(read("imports/ui/components/PriorityMessages.jsx"), /lazy\(\(\) => import\('\.\/PriorityMessageDialog\.jsx'\)\)/, "a priority message loads its dialog");
  assert.doesNotMatch(read("imports/ui/components/MessageListener.jsx"), /@mui|import PriorityMessageDialog|common\/confirm/, "the listener carries no dialog into the first load");
  assert.match(read("imports/ui/components/MessagesMenu.jsx"), /import\('\.\.\/common\/confirm'\)\.then/, "a message's dialog loads when clicked");
  const paper = read("imports/ui/components/MainPaper.jsx");
  assert.match(paper, /const VideoHelpGuides = lazy\(\(\) => import\('\.\.\/common\/VideoHelpGuides'\)\)/);
  assert.match(paper, /const \[guideOpen, setGuideOpen\] = useAtom\(videoGuideOpen\)\n\s+if \(guideOpen\) guiding\.current = true/, "the guides mount once opened, and stay for the closing slide");
  assert.match(paper, /\{guiding\.current && \(/);
});

// Eager headroom (perf/eager-headroom-1218): v2.62.0 left 370 B brotli under the bundle gate. What no first paint of /new,
// /library, a slate or the passkeys page shows left the first load: the sign-in page's single sign-on form (with Material
// UI's text field, its inputs and its select, about 10 KB brotli: sso-sign-in.jsx, loaded with Login and a recipe's
// install account step), the account pages' parts and their tabs (the loading screen reads only the spacing scale,
// account-space.mjs), Connect your agent's sheet and its dialog (mounted the first time it is opened; the menus' row reads
// only its words), the feedback rules (the header's button reads only its title), and the rules behind three of the
// routes' helpers (the recipe wizard's address, the brand kit's old link, Cloud Connect's flag), each now its own module.
test("the first load carries no single sign-on form, text field, tabs, account parts, agent sheet or the rules behind the routes' helpers", () => {
  for (const path of ["imports/ui/sso/sso-sign-in.jsx", "imports/ui/common/AccountLayout.jsx", "imports/ui/components/ConnectAgentSheet.jsx",
    "imports/api/common/connect-agent-sheet.mjs", "imports/api/common/chat-intents/agent-connect.mjs", "imports/api/common/mcp-install-links.mjs",
    "imports/api/common/feedback.mjs", "imports/api/common/login-return.mjs", "imports/ui/components/teams/team-settings-model.mjs",
    "imports/api/common/connect-protocol.mjs"]) {
    assert.ok(existsSync(join(app, path)), path + " exists");
    assert.ok(!shell.files.has(join(app, path)), path + " is in the first load");
  }
  for (const spec of ["@mui/material/TextField", "@mui/material/Tabs", "@mui/material/Dialog", "@mui/material/DialogContent", "@mui/material/DialogTitle",
    "@mui/material/Select", "@mui/material/InputBase", "@mui/material/OutlinedInput"]) {
    assert.ok(!shell.specs.has(spec), spec + " is in the first load");
  }
  // what stayed: the gate and /sso/done, the spacing scale, the sheet's words, the button's words and the routes' helpers
  for (const path of ["imports/ui/sso/sso.jsx", "imports/ui/common/account-space.mjs", "imports/api/common/connect-agent-words.mjs",
    "imports/api/common/feedback-words.mjs", "imports/api/common/recipe-install-path.mjs", "imports/ui/components/teams/branding-path.mjs",
    "imports/api/common/connect-on.mjs"]) assert.ok(shell.files.has(join(app, path)), path + " is in the first load");
  const read = (path) => readFileSync(join(app, path), "utf8");
  // each loads where it is used, and the old modules still say the same (they re-export what moved)
  assert.match(read("imports/ui/pages/Login.jsx"), /^import \{ SsoForAddress, SsoSignIn \} from '\.\.\/sso\/sso-sign-in'$/m);
  assert.match(read("imports/ui/components/recipes/InstallAccount.jsx"), /^import \{ SsoSignIn \} from '\.\.\/\.\.\/sso\/sso-sign-in'$/m);
  const main = read("imports/ui/Main.jsx");
  assert.match(main, /^const ConnectAgentSheetChunk = lazy\(\(\) => import\('\.\/components\/ConnectAgentSheet'\)\)$/m);
  assert.match(main, /const \[opened, setOpened\] = useAtom\(connectAgentOpen\)[\s\S]*?return wanted \|\| opened \? <Suspense fallback=\{null\}><ConnectAgentSheetChunk again=\{Boolean\(opened\)\} onClose=\{\(\) => setOpened\(false\)\} \/><\/Suspense> : null/, "the sheet mounts once opened, and stays for its closing");
  assert.doesNotMatch(main, /^import ConnectAgentSheet/m);
  // what follows a deleted team is for the few pages that have one to follow (2026-12-30: 1 KB gzip in every page's first load)
  assert.ok(!shell.files.has(join(app, "imports/ui/components/teams/delete-outcome.mjs")), "a deleted team's outcome loads where there is one");
  assert.match(read("imports/ui/common/AccountLayout.jsx"), /^export \{ COLUMN_WIDTH, MONO, SECTION_HEADING, SPACE, sectionHeading, space \} from '\.\/account-space\.mjs'$/m);
  assert.match(read("imports/api/common/connect-agent-sheet.mjs"), /^export \{ CONNECT_AGENT_WORDS \}$/m);
  assert.match(read("imports/api/common/feedback.mjs"), /^export \{ FEEDBACK_WORDS \} from '\.\/feedback-words\.mjs'$/m);
  assert.match(read("imports/api/common/login-return.mjs"), /^export \{ recipeInstallPath \}$/m);
  assert.match(read("imports/ui/components/teams/team-settings-model.mjs"), /^export \{ BRANDING_SECTION_PATH, brandingRedirectPath \} from '\.\/branding-path\.mjs'$/m);
  assert.match(read("imports/api/common/connect-protocol.mjs"), /^export \{ installConnectOn \} from '\.\/connect-on\.mjs'$/m);
});

test("a presentation loads nothing of its sound until somebody turns it on (docs/presentation-sound.md)", () => {
  for (const page of ["PresentSlate.jsx", "PresentPublishedSlate.jsx", "presentations/FollowPresentation.jsx"]) {
    const { files } = reachable(join(app, "imports/ui/components", page));
    const inside = [...files].map((path) => path.slice(app.length + 1));
    assert.ok(inside.includes("imports/ui/components/presentations/soundLoader.mjs"), `${page} can have sound`);
    assert.deepEqual(inside.filter((path) => /presentations\/sound\/|SoundSheet\.jsx$|SoundBank\.jsx$|sound-pack\.mjs$/.test(path)), [], `${page} fetches the player, the music and the sheet only then`);
  }
});

// None of it is in what the shell or a slate's first load fetches, its button and the words about music in the chat included.
test("a first load fetches nothing of sound", () => {
  assert.deepEqual([...files].map((path) => path.slice(app.length + 1)).filter((path) => /sound|\/music-|\/bank-pieces/i.test(path)), []);
});

test("a presentation loads nothing of 3D until a step is to be shown in it (docs/3d.md)", () => {
  const ui = join(app, "imports/ui/components");
  for (const page of ["PresentSlate.jsx", "PresentPublishedSlate.jsx", "presentations/FollowPresentation.jsx"]) {
    const { files, specs } = reachable(join(ui, page));
    const inside = [...files].map((path) => path.slice(app.length + 1));
    assert.ok(inside.includes("imports/ui/components/presentations/liftLoader.mjs"), `${page} can go into 3D`);
    assert.deepEqual(inside.filter((path) => /lift(Stage|Moves|Plan|Apply|Stills)\.mjs$|solidEngine\.mjs$/.test(path)), [], `${page} fetches these only when a step rises, or 3D is asked for`);
    assert.deepEqual([...specs].filter((spec) => /^(slateboxjs\/solid|three|manifold)/.test(spec)), [], page);
  }
});
