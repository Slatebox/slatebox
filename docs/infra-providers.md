# Living architecture: infrastructure providers

Six live-cloud providers draw what runs in a customer's cloud onto the infrastructure slate. All
six are **read only**: they make list, describe and get calls and nothing else, and a test proves
no create, update or delete call is reachable.

| Provider | Connect | What the customer does | Code |
| --- | --- | --- | --- |
| AWS | role | Click Connect AWS, click Create stack, type the 12-digit account number | `enterprise/server/infra/providers/aws.mjs`, [infra-aws.md](infra-aws.md) |
| Google Cloud | oauth | Click Connect, pick the Google account, allow read-only Google Cloud, pick projects | `providers/gcp.mjs`, `infra/cloud-connect.mjs`, [infra-gcp.md](infra-gcp.md) |
| Azure | oauth | Click Connect, sign in with a Microsoft work account, approve, pick subscriptions | `providers/azure.mjs`, `infra/cloud-connect.mjs`, [infra-azure.md](infra-azure.md) |
| Linode | token | Paste a read-only personal access token | `providers/linode.mjs` |
| Scaleway | token | Paste an access key, secret key and Project ID of a read-only IAM application | `providers/scaleway.mjs` |
| Kubernetes | agent | Name the cluster, run one `kubectl apply` (or the Helm chart) | `providers/kubernetes.mjs`, `infra/kubernetes/`, `enterprise/infra-agent/kubernetes/` |

## The registry

`enterprise/server/infra/registry.mjs` holds the six in one list and gives the rest of the app one
shape for each of them:

- `providerCards()` / `providerCard(id)`: the connect card (name, summary, what it reads, what it
  never does, steps, paste fields, scopes, where to cut access), built from each module's own card.
- `readOnlyCheck(id)`: the provider's own read-only guard behind one `(method, target)` signature.
- `runInventory(id, ctx, { regions })`: runs one provider and checks its answer: known kinds only,
  unique ids, edges between resources that landed, at most 2000 resources, and notes in plain words
  for anything cut. A failure comes back as `{ error: { code, message } }`.
- `inventoryAll(connections)`: one scheduled run over a person's connections, sharing the cap; one
  failing connection does not stop the others. It names `partialProviders`: any provider with a
  connection that failed, hit a cap, was not read, or had a list fail for a passing reason (a
  timeout, throttling, a 5xx). A steady refusal (the role or token was never allowed that area, an
  API that is off) is not partial. A list that names what it holds (all of Google Cloud's do) makes only
  those kinds partial, in `partialKinds` (`{ gcp: ['container'] }`), never the whole provider.
- `diffInventory(before, after, { partialProviders, partialKinds })`: drift across providers: added,
  removed and changed resources and edges. A provider, or a kind, that failed or was read only in part
  this time is never reported as removed, so a cut-short read never looks like deleted infrastructure.

Tokens and keys stay in the sealed vault; `ctx` passes straight to the provider and the registry
never logs it or returns it.

Kubernetes runs get `ctx.snapshots = connections.snapshotsFor(ownerId)`: it answers only that
person's live clusters, so a run can never draw someone else's cluster whatever connection id it is
handed.

## How the recipe uses them

Living architecture: infrastructure reads these six next to DigitalOcean, OVHcloud, Vultr and Hetzner,
through the same clouds vendor (`enterprise/server/recipes/vendors/clouds/`):

- **Picker (settings and the install wizard's Choose step).** `recipes.pickerOptions` with
  `infra-providers` answers one row per cloud, built from its registry card (summary, steps, links,
  what it never does). A cloud whose owner setup is not done is listed switched off with a plain
  sentence saying what it waits for (`OWNER_SETUP` in `enterprise/common/recipes/infra-providers.mjs`).
- **Connect.** Linode and Scaleway: paste the key (`recipes.clouds.connect`, people only, no
  idempotency record); it is checked with one GET and sealed (`infra:linode`, `infra:scaleway`). AWS:
  Connect opens AWS's quick-create stack page for a fresh ExternalId; the person types the account number
  and Slatebox takes the role once to check it (`infra:aws` keeps account, role name and ExternalId).
  Kubernetes: "Connect a cluster" calls `infra.kubernetes.connect` and shows the one-line install.
  Google Cloud and Azure: Connect answers a sign-in flow (`flowId`) that opens in the sign-in window on
  Google's or Microsoft's own page; the callback seals the tokens (`google://cloud`, `infra:azure`) and
  keeps one `cloudAccounts` row per person and cloud, never a token. The person then picks the projects
  or subscriptions to draw. The picks live in that recipe's `live` setting (`projects`,
  `subscriptions`), so one person's recipes in two teams read different ones, and with none picked
  nothing is read. An ended sign-in shows **Sign in again** and keeps the picks.
  A cloud that is busy holds nobody up: after 10 seconds the row says so and offers **Try again**.
- **Who sees the names.** The projects and subscriptions a person can pick, the names of their Kubernetes
  clusters and the link of their AWS role are answered to them, and to an agent of theirs whose token
  holds `recipes:grant`; any other token gets 403 `insufficient_scope`.
- **Runs.** Each scheduled run (every 6 hours), Run now and a push older than 30 minutes reads every
  cloud the live setting names. A registry cloud goes through `inventoryAll`; its answer is reduced to
  names and kinds (`registry-shape.mjs`). Nothing is called "In the repo, not running" when the run
  could not show it: a provider in `partialProviders`, any list not read (steady refusals too), a
  region not read (AWS reads us-east-1 when none is picked), or a Kubernetes workload (a manifest may
  be for another cluster). A run that read only part of a cloud names nothing gone since the last read.
  Kubernetes workloads are compared with the repositories' Deployments, StatefulSets, DaemonSets and
  Helm charts; the cluster's own namespaces (`kube-*`, `*-system`) never count.
- **Disconnecting.** Only the person can, in the recipe's settings. The sign-in or key, the names of what
  it could see, and what their recipes kept of that cloud's last answer go at once. Slates already drawn
  keep what they show until the recipe runs again, and the page says so. What was picked (projects,
  subscriptions) stays in the recipes' settings for the next time, until one is saved without that cloud.
- **Another account.** Connecting a second Google or Microsoft account replaces the first here. Slatebox
  doesn't ask who the account is, so it can't tell the first one's grant from the second's and doesn't end
  it: remove Slatebox from the first account at https://myaccount.google.com/connections or
  https://myapplications.microsoft.com/. One Google account used by two Slatebox accounts is one grant at
  Google: a disconnect by one ends it for both, and the other is asked to sign in again.
- **Leaving.** A recipe reads with the sign-in of the person it runs for. When that person leaves the
  team its recipes stop, and their sign-in stays theirs; when the account is removed the sign-in is too.
- **The sweep.** Pasted keys and the AWS role are their own record: the hourly connectors sweep keeps
  them (`credential-accounts.mjs` kind `infra`) until the person forgets them in the recipe's settings.

## Owner setup before it works live

1. **AWS principal keys:** an IAM user in Slatebox's AWS account allowed only
   `sts:AssumeRole` on `arn:aws:iam::*:role/SlateboxReadOnly-*`; its key sealed in
   `settings.infra.aws` (or the server's secret env), and the role template published at
   `settings.infra.aws.templateUrl` (or `SLATEBOX_AWS_TEMPLATE_URL`). See [infra-aws.md](infra-aws.md).
2. **Google OAuth verification for read-only scopes, once:** turn on seven Google Cloud APIs in the OAuth
   client's project, own the domain in Search Console, publish the branding, try the scopes on a test
   server, submit them, then add them to `settings.connectors.google.verifiedScopes`. See
   [infra-gcp.md](infra-gcp.md).
3. **A Microsoft Entra app only for Azure:** register it with Azure Service Management
   `user_impersonation` (delegated) and the connectors redirect address, enter it in Admin › AI control ›
   Integration apps, then set `settings.infra.azure.enabled: true`. Never the Continue with Microsoft app,
   which schools approve. See [infra-azure.md](infra-azure.md).
4. **Publish the Kubernetes reporter image:** build `ghcr.io/slatebox/k8s-reporter` for amd64 and
   arm64, push it, make the package public, and pin the digest in `manifest.mjs` and
   `chart/values.yaml`; then set `settings.infra.kubernetes.enabled`.

Until each step is done, that cloud's Connect stays off in the recipe and its runs answer "not on
here yet". Google Cloud and Azure also need something to sign in with on this server (the Google
client Drive uses; the Microsoft app for Azure).

Linode and Scaleway need nothing from the owner: the customer makes a read-only token.

Drift with these clouds compares a declared resource by the name its cloud shows: `name`, or Linode's
`label`, or AWS's `identifier`, `cluster_identifier`, `function_name`, `cluster_id`,
`replication_group_id`, or its `Name` tag. An AWS, Linode or Scaleway block with no name there is
named by the cloud, so it matches any name and is never called missing. What every account or network
starts with (an AWS default VPC and its `default` security group, Google Cloud's `default-allow-*`
rules, Scaleway's default VPC and security group) is never drift. A run with a list it could not read,
or other regions than last time, never counts resources as gone since the last read.
