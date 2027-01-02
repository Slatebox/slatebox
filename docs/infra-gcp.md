# Google Cloud for Living architecture (infrastructure)

The Google Cloud provider (`enterprise/server/infra/providers/gcp.mjs`) reads what runs in the projects
a person picks and draws it. People sign in with Google (`enterprise/server/infra/cloud-connect.mjs`);
nobody makes a service account or a key.

**Read only.** Every call is a GET to a Google Cloud API; anything else is refused in code before it is
sent (`scripts/infra-gcp.test.mjs` proves it). It never asks for secrets, logs, or what is inside a bucket
or database. Google's answers about services and virtual machines come with their settings (environment
variables, metadata); Slatebox drops those and never stores, shows or logs them. It keeps a short fixed list
of facts about each thing: its name, place, status and size, and what it connects to.

## For people

Click **Connect Google Cloud**, pick your Google account, leave the boxes ticked and allow. Then pick the
projects to draw. Slatebox reads those and no others, and sees only what your own Google Cloud roles let
you see; **Viewer** on a project is all it needs. A box left unticked is fine: the settings say what is
not read, and **Sign in again** adds it. **Disconnect** forgets the sign-in and tells Google to end it.
If Google Drive or Google Classroom is connected too, they share one grant at Google, so it is only
forgotten here; https://myaccount.google.com/connections ends all of them.

When Google does not answer for one kind of thing, or for one region of it, the run names that kind and
region, never calls anything of that kind gone, and keeps the rest.

## What each list needs

From each method's reference page and Google's own API descriptions
(`https://<api>.googleapis.com/$discovery/rest`), read 2026-12-22. Scopes start with
`https://www.googleapis.com/auth/`.

| Read | API | Scope |
| --- | --- | --- |
| Projects to pick from | Cloud Resource Manager v3 | `cloudplatformprojects.readonly` (see below) |
| Buckets (names) | Cloud Storage | `devstorage.read_only` |
| DNS zones | Cloud DNS | `ndev.clouddns.readonly` |
| Virtual machines, networks, subnets, firewalls, load balancers | Compute Engine | `compute.readonly` |
| Clusters and node pools | Kubernetes Engine | `container.read-only` |
| Services | Cloud Run Admin v2 | `run.readonly` |
| Redis | Memorystore for Redis | `redis.read-only` |

Google's pages disagree in three places:

- **Listing projects.** The `projects.search` page (updated 2025-06-11) takes
  `cloudplatformprojects.readonly`. Resource Manager's API description (revision 20261210) and Google's
  list of OAuth scopes (updated 2026-09-14) do not have that scope: they name `cloud-platform.read-only`.
  Only a real sign-in settles it, so both are built. Where the narrow one is turned down,
  `cloud-platform.read-only` stands in for projects, buckets and DNS; it is a broader read-only scope.
  Buckets and DNS have narrower ones, but the project list then needs the broader one anyway and it covers
  them, so asking for two more would add permissions and narrow nothing.
- **Cloud Run.** The reference pages name only `cloud-platform` (which can change things); the API
  description takes `run.readonly` for the same calls.
- **Memorystore.** The same: the page names `cloud-platform`, the API description takes `redis.read-only`.

None of these scopes is on Google's list of restricted scopes
(https://support.google.com/cloud/answer/13464325, read 2026-12-22).

Cloud SQL, Pub/Sub, Cloud Functions and Cloud Asset Inventory take only scopes that can also change things,
so Slatebox does not ask for them and does not draw those.

**Every region at once.** GKE, Memorystore and Cloud Functions take `-` for the location. Cloud Run does
not ("cannot be the `-` wildcard", `projects.locations.services.list`, updated 2026-02-10), and no Google
call names the regions a project uses. So Slatebox asks Google for the project's Cloud Run regions
(`GET run.googleapis.com/v1/projects/{project}/locations`) and reads each one, eight at a time, at most 60
a project and 1,500 a run; with regions picked in the recipe, only those. Cloud Run allows 3,000 reads a
minute in each region of a project (quota page, updated 2026-12-18).

## Owner setup (once)

In the Google Cloud project that owns the OAuth client Drive and Classroom use
(`settings.googleDocs.web`), in this order. Google takes a data access request only after the branding is
published (https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification,
updated 2026-11-18).

1. **Turn on seven APIs** (APIs & Services › Library): Cloud Resource Manager, Compute Engine, Kubernetes
   Engine, Cloud Storage, Cloud Run Admin, Cloud DNS, Google Cloud Memorystore for Redis. Turn on no others for this.
2. **Redirect address** (Google Auth Platform › Clients › the web client › Authorized redirect URIs):
   `<your Slatebox address>/connectors/oauth/callback`.
3. **Own the domain** in Google Search Console, with an account that is an Owner or Editor of the project.
4. **Branding:** fill in the page, **Verify Branding**, then **Publish branding** within 7 days. The home
   page must link to a privacy policy on the same domain that says what is read from Google Cloud and why.
5. **Try the scopes on a test server.** Name the seven full scopes from the table in its
   `settings.connectors.google.verifiedScopes` and connect once. Projects to pick from: use the seven. The
   note "Google does not let Slatebox list your projects" (and `gcp did not list projects: scope` in the
   log): use five instead, `cloud-platform.read-only`, `compute.readonly`, `container.read-only`,
   `run.readonly` and `redis.read-only`, and connect again. Anything else decides nothing: "Google did not
   list your projects just now" is often an API from step 1 that is off or still starting, and "This Google
   account sees no Google Cloud projects" is the wrong account.
6. **Declare those scopes** (Google Auth Platform › Data Access › Add or remove scopes). If the page will not
   take `cloudplatformprojects.readonly`, use the five and connect once with them before going on.
7. **Submit** (Google Auth Platform › Verification Center), with a reason per scope and an unlisted video.
   Each reason says what happened: write that `projects.search` refused the narrow scope only if it did; if
   it was the Data Access page that would not take it, write that. Google wants the video to show every sign-in
   of every OAuth client in the project (Continue with Google, Drive and Classroom too), each consent page in
   English with exactly the scopes on the form, and what each scope is used for
   (https://support.google.com/cloud/answer/13804565, https://support.google.com/cloud/answer/15549135, read
   2026-12-22).
8. **Turn it on** once Google has approved them: the same scopes in `settings.connectors.google.verifiedScopes`.
   Slatebox asks for the ones named there and no others, and offers Google Cloud once one of them lists projects.

Until Google approves, at most 100 people can allow them, counted over the project's whole life; the count
cannot be reset (https://support.google.com/cloud/answer/15549945, read 2026-12-22). So keep it to a test
server. While the publishing status is *Testing*, only test users can sign in and Google ends their sign-in
after seven days; *In production*, people see Google's unverified app warning first.

A company can set how long Google Cloud sign-ins last (Google Admin console › Security › Google Cloud
session control). Its recipes then ask for **Sign in again** that often, unless its admin marks Slatebox
trusted and exempts trusted apps.
