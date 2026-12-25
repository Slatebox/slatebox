# LMSs: opening Slatebox from Canvas, Moodle and others (LTI 1.3)

Slatebox is an LTI 1.3 tool with LTI Advantage. A learning management system (LMS) such as Canvas,
Moodle, Schoology, Blackboard Learn, D2L Brightspace or Sakai can open it in a course. Free and
open source (MIT), in Slatebox Cloud and on a self-hosted server alike.

What teachers get:

- **Add from Slatebox** (Deep Linking): in the LMS's content picker, a teacher picks one of their
  slates or presentations, and the LMS adds a link to the course. Once Slatebox Learn is here,
  courses and knowledge checks can be picked too, as graded items.
- **Open Slatebox from the course**: the link signs the teacher in to Slatebox and opens the slate,
  the presentation or, from a course menu, the class page.
- **The class list** (Names and Role Provisioning): on the class page, Bring in the class list reads
  the course's people from the LMS. The same list twice changes nothing; people who left are removed.
- **Grades** (Assignment and Grade Services): a finished, scored activity is sent to the LMS's grade
  column for that link. Slatebox Learn's knowledge checks are the first activity that sends a score.

Students: a student may only use Slatebox through a school account in classroom mode. Until
classroom mode is on for the server, a student who opens a Slatebox link from the LMS sees "Students
can open Slatebox from your LMS once classroom mode is on for this Slatebox server", no account is
made for them, and the class list is kept on the class only.

Nothing shows anywhere until an administrator registers an LMS: before that every `/lti/` address
answers 404.

## Before you start

LTI needs `SLATEBOX_KEY_ENCRYPTION_KEY` on the server (the same key that seals other secrets). The
first time an LMS is registered, Slatebox makes its own RSA signing key, seals the private half with
that key and publishes the public half at `/lti/jwks`. Every self-hosted server has its own key.

## Register an LMS (Admin › Integration apps)

A server administrator registers an LMS under **Admin › Integration apps › Learning management
systems (LTI 1.3)**. The LMS belongs to the administrator's current team.

### With Dynamic Registration (one link)

1. Choose **Make a registration link** and copy it. It works once, within 7 days.
2. In the LMS, paste it where the LMS asks for a tool's registration URL (LTI Advantage Dynamic
   Registration). The LMS opens the link, Slatebox shows what it asks for, and **Register Slatebox**
   finishes the setup. The LMS's window then closes.

### By hand

Enter these in the LMS (they are also shown, with Copy buttons, on the admin page):

| LMS field | Slatebox value |
| --- | --- |
| Login (OIDC initiation) URL | `https://<your Slatebox>/lti/login` |
| Launch (redirect) URL | `https://<your Slatebox>/lti/launch` |
| Deep Linking URL | `https://<your Slatebox>/lti/launch` |
| Public key set (JWKS) URL | `https://<your Slatebox>/lti/jwks` |
| Domain | your Slatebox host |

Then choose **Add an LMS by hand** in Slatebox and enter what the LMS shows you: its issuer (platform
id), the client id it gave Slatebox, the deployment id (leave it empty to take the first one used),
its authorization (OIDC auth) URL, its access token URL and its public key set (JWKS) URL.

In the LMS, allow Slatebox the class list (Names and Role Provisioning) and grades (Assignment and
Grade Services), and turn on the placements you want (for example the content picker in the editor or
the assignment page).

### Notes per LMS

Check your LMS's own guide for where these settings are; versions differ.

- **Canvas**: Admin › Developer Keys › add an LTI key (with Dynamic Registration, paste the link
  there). Then add the app to the account or course by its client id, and turn on the Deep Linking
  placements Canvas offers for it.
- **Moodle**: Site administration › Plugins › Activity modules › External tool › Manage tools: paste
  the link in Tool URL and choose Add LTI Advantage. Teachers then add an External tool activity.
- **D2L Brightspace**: Manage Extensibility › LTI Advantage › Register Tool (Dynamic, with the link,
  or Standard, by hand), then create a deployment and links.
- **Blackboard Learn**: register by hand. Blackboard uses an app registered in Anthology's
  Developer Portal; the administrator adds it by client id under LTI Tool Providers.
- **Sakai**: use the link where the LTI Advantage tool setup offers it; otherwise by hand.
- **Schoology**: by hand. Schoology's exact screens are not confirmed here yet.

## What Slatebox checks

- Every launch: the id_token's signature against the LMS's published keys (RS256 only), its issuer,
  audience (and the authorized party when there are several), expiry and issue time, the nonce
  (once only), the deployment, the LTI version and message type. The launch must come back to the
  browser that started it (a short-lived cookie); inside an LMS frame that blocks cookies, the page
  offers to open Slatebox in a new tab instead of signing anyone in.
- Accounts are keyed by the LMS and its user id, never matched by email. The address an LMS sends
  is not kept on the account (an LMS lets people set any address): a person adds and verifies their
  own address in Slatebox.
- The name of a person's last launch is kept beside their LMS id. When the LMS sends another person's name for the same id,
  the launch waits: an administrator says under Admin › Integration apps whether it is the same person under a new name, or
  a new person. Someone who is new can also start with an account of their own right away.
- Calls to the LMS (service tokens, class lists, grades) use a token Slatebox gets by signing a
  short JWT with its own key. In Slatebox Cloud they reach only public https addresses; a class list's
  next page is followed only on the LMS's own host.
- The activity log records an LMS registered, changed or removed, a registration link made, a
  class list brought in and an answer about a person's new name.

## For agents and the API

- `ltiPlatforms.get` (`get_lti_platforms`, administrators): the LMSs and the addresses to enter.
  Registering, changing and removing an LMS, making a registration link, and saying who a renamed
  person is, are in the app only: a new way in to sign people in is a person's change.
- `ltiClasses.list`, `ltiClasses.get`, `ltiClasses.sync` (`list_lti_classes`, `get_lti_class`,
  `sync_lti_class`): a teacher's LMS classes and their class lists, on every surface.
- The content picker (`ltiPicker.*`) answers the LMS from the teacher's browser, so it is in the app only.

## Where the code is

`web/app/server/lti/` (the rules, tested with node and a stub LMS in `scripts/lti.test.mjs`),
`web/app/server/actions/lti.mjs` (the actions), `web/app/imports/ui/lti/lti.jsx` (the pages a launch
opens) and `web/app/imports/ui/pages/admin/ai/LtiPlatforms.jsx` (the admin page). The seams for
classroom mode, Slatebox Learn's scores and Learn's courses are in `web/app/server/lti/seams.mjs`.
