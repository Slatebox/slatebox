// The consent screen an MCP app sends a person to (/oauth/consent), the connected apps in
// Profile → Developer, and the way back to consent after signing in.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loginDestination, rememberLoginReturn, recalledLoginReturn, updateAccessLoginPath } from "../web/app/imports/api/common/login-return.mjs";
import { missingAccessText } from "../web/app/imports/api/common/token-permissions.mjs";

const read = (path) => readFile(new URL(`../web/app/${path}`, import.meta.url), "utf8");
const consent = await read("imports/ui/pages/OAuthConsent.jsx");
const developer = await read("imports/ui/components/profile/DeveloperAccess.jsx");
const routes = await read("client/main.jsx");
const login = await read("imports/ui/pages/Login.jsx");
const loginLink = await read("imports/ui/pages/ConfirmAddress.jsx");
const oauthMethods = await read("server/oauth/meteor.js");
const profile = await read("imports/ui/pages/Profile.jsx");

test("the consent page uses the account layout and names the app, where it returns, and each permission", () => {
  assert.match(consent, /from '\.\.\/common\/AccountLayout'/);
  assert.match(consent, /<AccountPage/);
  assert.match(consent, /<AccountSection/);
  assert.match(consent, /<AccountActions/);
  assert.match(consent, /request\.client\.name/);
  assert.match(consent, /request\.client\.redirectHost/);
  assert.match(consent, /Slatebox has not checked this app/);
  assert.match(consent, /CONSTANTS\.methods\.oauth\.describe/);
  assert.match(consent, /CONSTANTS\.methods\.oauth\.decide/);
  // The person may untick permissions; Allow needs at least one.
  assert.match(consent, /disabled=\{busy \|\| !chosen\.length\}/);
  // One list of permission words, shared with the token form.
  assert.match(consent, /tokenPermissions/);
  assert.match(developer, /tokenPermissions/);
});

test("the consent page refuses to run inside a frame and sends guests to sign in, never to Allow", () => {
  assert.match(consent, /window\.top !== window\.self/);
  assert.match(consent, /isAnonymous/);
  assert.match(consent, /\/login\?oauth=/);
  assert.match(consent, /window\.location\.assign\(decided\.redirectTo\)/);
});

test("the consent route is a page of its own, like sign-in, outside the app's chrome", () => {
  assert.match(routes, /path="\/oauth\/consent"/);
  assert.match(routes, /<OAuthConsent \/>/);
});

test("Profile → Developer lists connected apps apart from personal tokens, with Disconnect", () => {
  assert.match(developer, /Connected apps/);
  assert.match(developer, /token\.kind === 'oauth'/);
  assert.match(developer, /Disconnect/);
  assert.match(developer, /\{instance\.connect\.hosted\}/);
});

test("after signing in, a person waiting on consent goes back to it", () => {
  assert.equal(loginDestination(new URLSearchParams("oauth=0123456789abcdef0123456789abcdef")), "/oauth/consent?request=0123456789abcdef0123456789abcdef");
  assert.equal(loginDestination(new URLSearchParams("oauth=../../evil")), "/");
  assert.equal(loginDestination(new URLSearchParams("room=abcdef0123")), "/workshops?room=abcdef0123");
  assert.equal(loginDestination(new URLSearchParams("")), "/");
  // The phone app's Delete account signs in first, then lands on Profile.
  assert.equal(loginDestination(new URLSearchParams("to=profile")), "/profile");
  assert.equal(loginDestination(new URLSearchParams("to=/evil")), "/");
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  rememberLoginReturn(storage, "/oauth/consent?request=0123456789abcdef0123456789abcdef", 1000);
  assert.equal(recalledLoginReturn(storage, 1000 + 60_000), "/oauth/consent?request=0123456789abcdef0123456789abcdef");
  assert.equal(recalledLoginReturn(storage, 1000 + 60_000), "/", "read once");
  rememberLoginReturn(storage, "/profile", 1000);
  assert.equal(recalledLoginReturn(storage, 1000 + 60_000), "/profile", "a login link opened from the phone app's Delete account");
  rememberLoginReturn(storage, "/workshops?room=abcdef0123", 1000);
  assert.equal(recalledLoginReturn(storage, 1000 + 31 * 60_000), "/", "lapses after thirty minutes");
  storage.setItem("slatebox.workshopLogin", "https://evil.example|1000");
  assert.equal(recalledLoginReturn(storage, 2000), "/");
  assert.match(login, /loginDestination\(query\)/);
  assert.match(loginLink, /recalledLoginReturn\(window\.localStorage/);
});

test("each permission is explained in plain words on the consent page and the token form", async () => {
  const { tokenPermissions } = await import("../web/app/imports/api/common/token-permissions.mjs");
  const { API_TOKEN_SCOPES } = await import("../web/app/server/api-token-core.mjs");
  assert.deepEqual(tokenPermissions.map(({ scope }) => scope), API_TOKEN_SCOPES);
  assert.match(tokenPermissions.find(({ scope }) => scope === "slates:delete").explain, /delete/i);
  for (const { scope, label, explain } of tokenPermissions) {
    assert.ok(label, scope);
    assert.equal(typeof explain, "string", scope);
    assert.ok(explain.length >= 20 && explain.length <= 200, scope);
    assert.match(explain, /^[A-Z].*\.$/, scope);
    assert.doesNotMatch(explain, /\b(scope|OAuth|token|API)\b/, `${scope}: plain words`);
  }
  assert.match(consent, /explain/);
});

// Restated 2026-11-27 (photos from the phone app): the verified app may also ask to add photos. Reading
// is what it is for and stays a plain line marked read only; adding photos is a box the person may untick.
test("Slatebox's own app gets a verified consent: reading listed as read only, adding photos a box to untick; other apps keep the warning", () => {
  const verified = consent.slice(consent.indexOf("} else if (request.client.verified) {"), consent.indexOf("  } else {\n    const offered"));
  assert.ok(verified.length > 100, "a branch of its own for verified clients");
  assert.match(verified, /Verified: this is Slatebox’s own app/);
  assert.match(verified, /title=\{`Allow \$\{request\.client\.name\} to open your slates\?`\}/);
  assert.match(verified, /It shows you the slates you can open, as you\. It reads, and if you allow it, adds the photos you take to slates you can edit\. It cannot change, share or delete anything else\./);
  // A request that asks for reading only keeps the read-only words.
  assert.match(verified, /It only reads: it cannot change, share or delete anything\./);
  assert.match(verified, /You can disconnect it at any time in Profile → Developer\./);
  // "(read only)" follows slates:read only; every other permission is a checkbox over chosen.
  assert.match(verified, /scope === 'slates:read' \? \([\s\S]*?\{label\} \(read only\)[\s\S]*?\) : \([\s\S]*?<Checkbox[\s\S]*?checked=\{chosen\.includes\(scope\)\}/);
  assert.equal(verified.match(/\(read only\)/g).length, 1);
  assert.match(verified, /offered\.map/);
  assert.doesNotMatch(verified, /has not checked/);
  // The third-party branch still warns.
  const third = consent.slice(consent.indexOf("  } else {\n    const offered"));
  assert.match(third, /Slatebox has not checked this app/);
  assert.match(third, /Allow it only if you\s+started connecting it just now/);
});

test("adding photos has its own permission, in plain words, with the location promise", async () => {
  const { tokenPermissions } = await import("../web/app/imports/api/common/token-permissions.mjs");
  assert.deepEqual(tokenPermissions.find(({ scope }) => scope === "slates:add-photo"), {
    scope: "slates:add-photo",
    label: "Add photos to slates I can edit",
    explain: "Take a photo or pick one from your phone and add it to a slate as a picture note. It cannot change, move or delete anything else. The photo's location data is removed before it's saved.",
  });
});

// PROD 2026-12-16: outside connections made before slates:share became a default could not invite. Profile → Developer
// names each one and offers Update access, which opens the same consent page; nothing changes until the person allows.
test("Connected apps names an app missing a default permission, with one Update access button to the consent page", () => {
  assert.equal(missingAccessText("Claude", ["slates:share"]), "Claude can't invite people to your slates yet. Update its access to allow it.");
  assert.equal(missingAccessText("Cursor", ["slates:write", "slates:share"]), "Cursor can't edit your slates or invite people to your slates yet. Update its access to allow it.");
  assert.match(developer, /Meteor\.callAsync\(CONSTANTS\.methods\.oauth\.needsAccess\)/);
  assert.match(developer, /apps\.filter\(\(token\) => needs\[token\._id\]\?\.length\)/);
  assert.match(developer, />\s*Update access\s*</);
  assert.match(developer, /onClick=\{\(\) => updateAccess\(token\._id\)\}/);
  // The button only starts the consent: it goes to the page the server names, never changes scopes itself.
  assert.match(developer, /CONSTANTS\.methods\.oauth\.updateAccess, \{ connectionId/);
  assert.match(developer, /window\.location\.assign\(consentPath\)/);
  assert.doesNotMatch(developer, /apiTokens\.update|grantedScopes/);
});

test("the link a refusal hands the agent (?update=&allow=) goes to the consent page once, and Allow comes back to a plain note", () => {
  assert.match(developer, /query\.get\('update'\)/);
  assert.match(developer, /query\.get\('allow'\)/);
  // the address loses the link before leaving, so Back from the consent page does not start it again
  assert.match(developer, /setQuery\(\{ tab: 'developer' \}, \{ replace: true \}\)\n\s+updateAccess\(updateId, allowScope \? \[allowScope\] : undefined\)/);
  assert.match(developer, /query\.get\('updated'\)/);
  assert.match(developer, /Access updated\. Ask your agent to try again\./);
});

test("the consent page asks an already-connected app's person only for the new permissions, listing what it has", () => {
  assert.match(consent, /\} else if \(request\.update\) \{/);
  assert.match(consent, /Let \$\{request\.client\.name\} do more\?/);
  assert.match(consent, /request\.held\.includes\(scope\)/);
  assert.match(consent, /It can already/);
  assert.match(consent, />\s*Not now\s*</);
  // the update branch comes before the first-time branches, so an update is never shown as a new connection
  assert.ok(consent.indexOf("} else if (request.update) {") < consent.indexOf("} else if (request.client.verified) {"));
  // the server shows an update request only to the person who started it
  assert.match(oauthMethods, /oauth\.describeRequest\(requestId, \{ userId: this\.userId \}\)/);
  assert.match(oauthMethods, /CONSTANTS\.methods\.oauth\.needsAccess, CONSTANTS\.methods\.oauth\.updateAccess\]\.forEach/);
});

// The link reaches a browser that is not signed in: a fresh /profile starts a guest, whose page has no Developer tab.
// It offers Sign in and comes back to the same link; Profile → Developer waits for the account before starting it.
test("an update-access link opened signed out signs in first and comes back to it", () => {
  const q = (search) => new URLSearchParams(search);
  assert.equal(updateAccessLoginPath(q("tab=developer&update=Ab12cd&allow=slates:share")), "/login?update=Ab12cd&allow=slates:share");
  assert.equal(updateAccessLoginPath(q("tab=developer&update=Ab12cd")), "/login?update=Ab12cd");
  assert.equal(updateAccessLoginPath(q("tab=developer&update=Ab12cd&allow=ai:admin")), "/login?update=Ab12cd");
  assert.equal(updateAccessLoginPath(q("tab=developer&update=../x")), null);
  assert.equal(updateAccessLoginPath(q("tab=developer")), null);
  assert.equal(loginDestination(q("update=Ab12cd&allow=slates:delete")), "/profile?tab=developer&update=Ab12cd&allow=slates:delete");
  // an emailed sign-in link comes back to it as well (the remembered return accepts it)
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
  rememberLoginReturn(storage, "/profile?tab=developer&update=Ab12cd&allow=slates:share", 1000);
  assert.equal(recalledLoginReturn(storage, 2000), "/profile?tab=developer&update=Ab12cd&allow=slates:share");
  assert.match(profile, /const updateLogin = updateAccessLoginPath\(searchParams\)/);
  assert.match(profile, /Sign in to update your agent's access to Slatebox\./);
  assert.match(developer, /if \(!updateId \|\| !member\) return/);
  assert.match(developer, /!Meteor\.user\(\)\.isAnonymous && !Meteor\.loggingIn\(\)/);
});

// directory-consent-dropoff 2026-12-17: the Claude directory's Connect lands a new person on the consent page signed
// out. That step said only "Sign in to connect Claude" and offered Google or GitHub one page later. It now says what is
// being connected and offers Continue with Google / GitHub on the page, coming back to it.
test("signed out, the consent page says what is being connected and offers Google / GitHub there, coming back to it", async () => {
  const { connectTitle, connectSignInCopy, connectLoginWelcome } = await import("../web/app/imports/api/common/oauth-connect-copy.mjs");
  assert.equal(connectTitle("Claude"), "Connect Slatebox to Claude");
  assert.equal(connectTitle("  Claude \n "), "Connect Slatebox to Claude");
  assert.equal(connectTitle(""), "Connect an app");
  assert.equal(connectTitle(null), "Connect an app");
  assert.equal(connectTitle("x".repeat(200)).length, "Connect Slatebox to ".length + 80);
  const out = connectSignInCopy("Claude", { oneTap: true });
  assert.equal(out.heading, "Sign in or sign up to connect");
  assert.match(out.lede, /^Claude wants to use Slatebox for you\. Sign in, or sign up free in one tap\./);
  assert.match(out.lede, /choose what Claude may do\.$/);
  // no provider set up here (a self-hosted install): no "one tap" promise
  assert.doesNotMatch(connectSignInCopy("Claude", { oneTap: false }).lede, /one tap/);
  const guest = connectSignInCopy("Claude", { guest: true, oneTap: true });
  assert.equal(guest.heading, "Sign up to connect");
  assert.match(guest.lede, /A guest account can’t connect apps: sign up free and your slates come with you\./);
  assert.deepEqual(connectLoginWelcome("ChatGPT"), { heading: "Connect Slatebox to ChatGPT", lede: "Sign in, or create a free account. Then you go back and choose what ChatGPT may do." });
  for (const text of [out.lede, guest.lede, connectLoginWelcome("Claude").lede]) assert.doesNotMatch(text, /\bAI\b/);

  // the page: the title names the app (outside apps only), the provider buttons come back to this page
  assert.match(consent, /<AccountPage title=\{connectTitle\(request && !request\.update && !request\.client\?\.verified \? request\.client\?\.name : null\)\}>/);
  const signedOut = consent.slice(consent.indexOf("} else if (!user || user.isAnonymous) {"), consent.indexOf("} else if (request.update) {"));
  assert.match(signedOut, /connectSignInCopy\(request\.client\.name, \{ guest: Boolean\(user\?\.isAnonymous\), oneTap: providers\.length > 0 \}\)/);
  assert.match(signedOut, /<SocialSignIn next=\{here\}/);
  assert.match(consent, /const here = `\/oauth\/consent\?request=\$\{encodeURIComponent\(requestId\)\}`/);
  assert.match(signedOut, /to=\{signUp\}>Create an account</);
  assert.match(signedOut, /to=\{signIn\}>Sign in</);
  assert.match(consent, /const providers = useSocialProviders\(\)/);
  // the sign-in page it links to says the same
  assert.match(login, /const connecting = useConnectingApp\(query\.get\('oauth'\)\)/);
  // the app being connected goes before an invitation's words, and those before the plain greeting
  assert.match(login, /const invited = query\.get\('to'\) === 'invitations' \? INVITED_WELCOME : greeting\n\s*const welcome = connecting \? connectLoginWelcome\(connecting\) : invited/);
  assert.match(login, /CONSTANTS\.methods\.oauth\.describe, \{ requestId \}/);
});

test("an account made from the consent page's Create an account says it goes back to finish connecting", async () => {
  const { signupNote, signupReturn } = await import("../web/app/imports/ui/pages/signup-return.mjs");
  const back = signupReturn(new URLSearchParams("oauth=0123456789abcdef0123456789abcdef"));
  assert.equal(back, "/oauth/consent?request=0123456789abcdef0123456789abcdef");
  assert.equal(signupNote(back), "Then you go back to finish connecting the app.");
  assert.equal(signupNote(null), "");
  assert.equal(signupNote("/profile?tab=credits&pay=pro"), "");
  const signup = await read("imports/ui/pages/SignUp.jsx");
  assert.match(signup, /registrationMessage: signupNote\(back\)/);
});

// Found by oauth-new-person.spec.mjs on a local app (2026-12-17): when the confirmation email could not be sent, the
// account was saved but the save ended as a failure, so someone who made an account from an agent's consent page was
// left on My slates with the connection waiting. It now goes on as saved, back to the consent page.
test("an account saved without its confirmation email still goes back to where it was going", async () => {
  const { savedWithoutEmail } = await import("../web/app/imports/ui/common/guestRegistration.mjs");
  const reason = "Your account is saved. Email delivery failed. Request a new verification email from your profile.";
  assert.deepEqual(savedWithoutEmail({ error: "verification-delivery", reason }), { verificationEmailSent: false, deliveryFailed: true, text: reason });
  assert.equal(savedWithoutEmail({ error: "email-taken", reason: "taken" }), null);
  assert.equal(savedWithoutEmail(null), null);
  const register = await read("imports/ui/common/Register.jsx");
  const identify = register.slice(register.indexOf("async function identifyUser()"), register.indexOf("async function sendVerificationEmail()"));
  assert.match(identify, /const saved = savedWithoutEmail\(err\)\n\s*if \(saved\) return saved\n\s*showError\(err\)/);
  assert.match(register, /text: outcome\?\.deliveryFailed \? outcome\.text : text,/);
  assert.match(register, /say\(identified, after\)/);
  // the save's way back is unchanged: once saved, back to the page that sent the person (the consent page)
  assert.match(register, /const back = getRegistrationDetails\.returnAfterSave \? getRegistrationDetails\.loginReturn : null\n\s*if \(back && back !== `\$\{window\.location\.pathname\}\$\{window\.location\.search\}`\) history\(back\)/);
});

// Review 2026-12-17: a passkey's claim saves the account before the confirmation email too (server/passkeys/core.mjs
// returns sendVerification), so its 'verification-delivery' is the same saved account; and a member's own Send
// verification email, when delivery fails, says so instead of "requires a mail server".
test("a passkey save without its confirmation email goes on as saved, and a member's failed send says delivery failed", async () => {
  const register = await read("imports/ui/common/Register.jsx");
  const passkey = register.slice(register.indexOf("async function identifyWithPasskey()"), register.indexOf("async function identifyUser()"));
  assert.match(passkey, /catch \(err\) \{[\s\S]*?const saved = savedWithoutEmail\(err\)\n\s*if \(saved\) return saved\n\s*const text = browserErrorText\(err\)/);
  const send = register.slice(register.indexOf("async function sendVerificationEmail()"), register.indexOf("async function anyOtherUsersWithEmail("));
  assert.match(send, /if \(identified\?\.deliveryFailed\) text = identified\.text/);
  assert.match(send, /severity: identified\?\.deliveryFailed \? 'warning' : 'info'/);
});
