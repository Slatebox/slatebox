# Living architecture: infrastructure providers

Six live-cloud providers draw what runs in a customer's cloud onto the infrastructure slate. All
six are **read only**: they make list, describe and get calls and nothing else, and a test proves
no create, update or delete call is reachable.

| Provider | Connect | What the customer does | Code |
| --- | --- | --- | --- |
| AWS | role | Click Connect AWS, click Create stack, type the 12-digit account number | `enterprise/server/infra/providers/aws.mjs`, [infra-aws.md](infra-aws.md) |
| Google Cloud | oauth | Click Connect, pick the Google account, allow read-only Google Cloud, pick projects | `providers/gcp.mjs`, `infra/gcp-connect.mjs` |
| Azure | oauth | Click Connect, sign in with a Microsoft work account, approve | `providers/azure.mjs`, [infra-azure.md](infra-azure.md) |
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
  API that is off) is not partial.
- `diffInventory(before, after, { partialProviders })`: drift across providers: added, removed and
  changed resources and edges. A provider that failed or read only part of the estate this time is
  never reported as removed, so a cut-short read never looks like deleted infrastructure.

Tokens and keys stay in the sealed vault; `ctx` passes straight to the provider and the registry
never logs it or returns it.

When wiring Kubernetes into the recipe, give the provider `ctx.snapshots =
connections.snapshotsFor(ownerId)`: it answers only that person's live clusters, so a run can never
draw someone else's cluster whatever connection id it is handed.

## Owner setup before it works live

1. **AWS principal keys:** an IAM user in Slatebox's AWS account allowed only
   `sts:AssumeRole` on `arn:aws:iam::*:role/SlateboxReadOnly-*`; its key sealed in
   `settings.infra.aws` (or the server's secret env), and the role template published at
   `settings.infra.aws.templateUrl`. See [infra-aws.md](infra-aws.md).
2. **Google OAuth verification for the read-only scope:** turn on the listed Google Cloud APIs in
   the OAuth client's project, add `cloud-platform.read-only` under Data access, and finish Google's
   sensitive-scope verification; then add the scope to `settings.connectors.google.verifiedScopes`.
   See the header of `enterprise/server/infra/gcp-connect.mjs`.
3. **Entra API permission:** on the existing Microsoft sign-in app, add Azure Service Management
   `user_impersonation` (delegated) and the connectors redirect address. See
   [infra-azure.md](infra-azure.md).
4. **Publish the Kubernetes reporter image:** build `ghcr.io/slatebox/k8s-reporter` for amd64 and
   arm64, push it, make the package public, and pin the digest in `manifest.mjs` and
   `chart/values.yaml`; then set `settings.infra.kubernetes.enabled`.

Linode and Scaleway need nothing from the owner: the customer makes a read-only token.
